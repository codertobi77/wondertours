/**
 * Migration des données Aiven PostgreSQL → MySQL (cible LWS Perso).
 *
 * Trois modes :
 *   --dry-run            Lecture seule sur la source : compteurs par table,
 *                        orientation de la table de jointure circuits↔catégories,
 *                        clés orphelines éventuelles. Ne modifie rien.
 *   --sql=<fichier>      Génère un fichier SQL d'INSERT (à importer dans
 *                        phpMyAdmin, base cible déjà créée par les migrations).
 *   --import --force     Transfert direct : vide la cible puis insère les
 *                        lignes via Prisma (DATABASE_URL cible =
 *                        TARGET_DATABASE_URL). Exige --force (destructif).
 *
 * Source : SOURCE_DATABASE_URL (défaut : DATABASE_URL si c'est un postgres).
 * Le schéma cible MySQL vient de prisma/migrations (provider mysql).
 * La base LWS n'est en général pas joignable directement (P1001 : accès
 * distant fermé) — voie normale : importer dans phpMyAdmin le SQL de
 * prisma/migrations/20261124000000_mysql_init/migration.sql (ou sa
 * régénération `prisma migrate diff --from-empty
 * --to-schema prisma/schema.prisma --script` ; --to-schema-datamodel
 * n'existe plus en Prisma 7), puis le fichier produit par --sql ci-dessous.
 * La voie directe suppose `bun run db:deploy` + --import possibles,
 * donc une base joignable depuis cette machine.
 *
 * Ne pas lancer `bun run db:seed` sur la cible après coup : le seed
 * réécrirait les paramètres (contact, localisation…) avec les valeurs
 * statiques par défaut, et les comptes migrés portent déjà leurs mots
 * de passe hashés.
 */
import { Pool } from "pg";
import { writeFileSync } from "node:fs";

/** Tables dans l'ordre des dépendances (parents d'abord). */
const TABLES = [
  "users",
  "destinations",
  "categories",
  "blog_categories",
  "services",
  "settings",
  "contact_requests",
  "circuits",
  "_CategoryToCircuit",
  "testimonials",
  "blog_posts",
  "bookings",
  "password_reset_tokens",
  "media_library",
] as const;

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const force = args.includes("--force");
const sqlArg = args.find((a) => a.startsWith("--sql="))?.slice("--sql=".length);
const importMode = args.includes("--import");

const sourceUrl =
  process.env.SOURCE_DATABASE_URL ??
  (process.env.DATABASE_URL?.startsWith("postgres")
    ? process.env.DATABASE_URL
    : undefined);
if (!sourceUrl) {
  console.error(
    "SOURCE_DATABASE_URL (PostgreSQL) requise — ou DATABASE_URL postgres dans .env."
  );
  process.exit(1);
}

const needsSsl = /aivencloud|sslmode=require/.test(sourceUrl);
const cleanSourceUrl = (() => {
  const url = new URL(sourceUrl);
  url.searchParams.delete("sslmode");
  return url.toString();
})();
const pool = new Pool({
  connectionString: cleanSourceUrl,
  ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
});

async function readTable(table: string): Promise<Record<string, unknown>[]> {
  const { rows } = await pool.query(`SELECT * FROM "${table}"`);
  return rows as Record<string, unknown>[];
}

async function counts(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const table of TABLES) {
    const { rows } = await pool.query(
      `SELECT COUNT(*)::int AS n FROM "${table}"`
    );
    out[table] = rows[0].n as number;
  }
  return out;
}

/** Détecte l'orientation A/B de _CategoryToCircuit par appartenance. */
async function detectJoinOrientation(
  joinRows: Record<string, unknown>[],
  categoryIds: Set<string>,
  circuitIds: Set<string>
): Promise<"AB" | "BA"> {
  const aInCat = joinRows.every((r) => categoryIds.has(String(r.A)));
  const bInCircuit = joinRows.every((r) => circuitIds.has(String(r.B)));
  if (aInCat && bInCircuit) return "AB";
  const aInCircuit = joinRows.every((r) => circuitIds.has(String(r.A)));
  const bInCat = joinRows.every((r) => categoryIds.has(String(r.B)));
  if (aInCircuit && bInCat) return "BA";
  throw new Error(
    "_CategoryToCircuit : orientation A/B indétectable (lignes incohérentes des deux côtés)"
  );
}

function sqlLiteral(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "boolean") return value ? "1" : "0";
  if (typeof value === "number" || typeof value === "bigint")
    return String(value);
  if (value instanceof Date) return `'${value.toISOString().slice(0, 19).replace("T", " ")}.${String(value.getMilliseconds()).padStart(3, "0")}'`;
  if (Buffer.isBuffer(value)) return `X'${value.toString("hex")}'`;
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return `'${text.replace(/\\/g, "\\\\").replace(/'/g, "''")}'`;
}

function insertStatement(
  table: string,
  rows: Record<string, unknown>[]
): string {
  if (rows.length === 0) return "";
  const columns = Object.keys(rows[0]);
  const values = rows
    .map(
      (row) =>
        `(${columns.map((c) => sqlLiteral(row[c])).join(", ")})`
    )
    .join(",\n");
  return `INSERT INTO \`${table}\` (\`${columns.join("`, `")}\`) VALUES\n${values};\n`;
}

function paramValue(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === "object" && !(value instanceof Date) && !Buffer.isBuffer(value)) {
    return JSON.stringify(value);
  }
  return value;
}

async function main() {
  if (!dryRun && !sqlArg && !importMode) {
    console.error("Mode requis : --dry-run | --sql=<fichier> | --import --force");
    process.exit(1);
  }

  const sourceCounts = await counts();
  console.log("Lignes source (PostgreSQL) :");
  for (const [table, n] of Object.entries(sourceCounts)) {
    console.log(`  ${table}: ${n}`);
  }

  // Orientation de la jointure, vérifiée sur les vraies données.
  const [categoryRows, circuitRows, joinRows] = await Promise.all([
    readTable("categories"),
    readTable("circuits"),
    readTable("_CategoryToCircuit"),
  ]);
  const orientation =
    joinRows.length > 0
      ? await detectJoinOrientation(
          joinRows,
          new Set(categoryRows.map((r) => String(r.id))),
          new Set(circuitRows.map((r) => String(r.id)))
        )
      : "AB";
  console.log(
    `_CategoryToCircuit : ${joinRows.length} ligne(s), orientation A→Category/B→Circuit : ${orientation === "AB" ? "oui" : "NON (inversée — corrigée au transfert)"}`
  );

  if (dryRun) {
    console.log("\nDry-run terminé : aucune écriture effectuée.");
    await pool.end();
    return;
  }

  // Lecture complète (sauf jointure, traits séparément ci-dessous).
  const data = new Map<string, Record<string, unknown>[]>();
  for (const table of TABLES) {
    if (table === "_CategoryToCircuit") continue;
    data.set(table, await readTable(table));
  }
  const joinData = joinRows.map((r) =>
    orientation === "AB" ? r : { A: r.B, B: r.A }
  );
  data.set("_CategoryToCircuit", joinData);

  if (sqlArg) {
    const chunks: string[] = [
      "-- Migration Aiven PostgreSQL -> MySQL LWS (données uniquement).",
      "-- Prérequis : le schéma MySQL (prisma migrate deploy ou SQL de",
      "-- `prisma migrate diff` importé dans la base cible).",
      "SET NAMES utf8mb4;",
      "SET FOREIGN_KEY_CHECKS=0;",
      "",
    ];
    for (const table of TABLES) {
      const rows = data.get(table) ?? [];
      if (rows.length === 0) continue;
      chunks.push(`-- ${table} (${rows.length})`);
      for (let i = 0; i < rows.length; i += 200) {
        chunks.push(insertStatement(table, rows.slice(i, i + 200)));
      }
    }
    chunks.push("SET FOREIGN_KEY_CHECKS=1;", "");
    writeFileSync(sqlArg, chunks.join("\n"), "utf8");
    console.log(`\nSQL écrit dans ${sqlArg} — importez-le via phpMyAdmin.`);
    await pool.end();
    return;
  }

  // --import : transfert direct via Prisma vers TARGET_DATABASE_URL (MySQL).
  if (!force) {
    console.error("--import exige --force (la cible est vidée au préalable).");
    process.exit(1);
  }
  const targetUrl = process.env.TARGET_DATABASE_URL;
  if (!targetUrl?.startsWith("mysql")) {
    console.error("TARGET_DATABASE_URL=mysql://… requise pour --import.");
    process.exit(1);
  }
  process.env.DATABASE_URL = targetUrl;
  const { prisma } = await import("@/lib/db");

  try {
    await prisma.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=0");
    for (const table of [...TABLES].reverse()) {
      await prisma.$executeRawUnsafe(`TRUNCATE TABLE \`${table}\``);
    }
    for (const table of TABLES) {
      const rows = data.get(table) ?? [];
      if (rows.length === 0) continue;
      const columns = Object.keys(rows[0]);
      const placeholders = columns.map(() => "?").join(", ");
      await prisma.$transaction(async (tx) => {
        for (let i = 0; i < rows.length; i += 200) {
          const slice = rows.slice(i, i + 200);
          const valuesSql = slice
            .map(() => `(${placeholders})`)
            .join(", ");
          const params = slice.flatMap((row) =>
            columns.map((c) => paramValue(row[c]))
          );
          await tx.$executeRawUnsafe(
            `INSERT INTO \`${table}\` (\`${columns.join("`, `")}\`) VALUES ${valuesSql}`,
            ...(params as never[])
          );
        }
      });
      console.log(`  ${table}: ${rows.length} ligne(s) insérée(s)`);
    }
    await prisma.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS=1");

    console.log("\nVérification des compteurs cible :");
    let mismatch = 0;
    for (const table of TABLES) {
      const rows = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
        `SELECT COUNT(*) AS n FROM \`${table}\``
      );
      const target = Number(rows[0].n);
      const ok = target === sourceCounts[table];
      if (!ok) mismatch++;
      console.log(
        `  ${table}: source=${sourceCounts[table]} cible=${target} ${ok ? "OK" : "ÉCART"}`
      );
    }
    if (mismatch > 0) {
      console.error(`\n${mismatch} table(s) en écart — ne pas basculer.`);
      process.exit(1);
    }
    console.log("\nImport terminé, compteurs concordants.");
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch(async (error) => {
  console.error(error);
  await pool.end().catch(() => {});
  process.exit(1);
});

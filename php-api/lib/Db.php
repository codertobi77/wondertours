<?php

declare(strict_types=1);

namespace WT;

/**
 * Accès base de données via PDO, pilote selon le schéma de DATABASE_URL :
 *   - postgres/postgresql/pgsql → pdo_pgsql (Aiven, sslmode de l'URL) ;
 *   - mysql/mariadb (défaut) → pdo_mysql utf8mb4.
 * Fuseau de session UTC dans les deux cas (rendu déterministe des dates),
 * requêtes préparées natives. Le SQL courant est portable entre les deux
 * dialectes, sauf exceptions explicites (ex. upsert des paramètres).
 *
 * Équivalent PDO des erreurs Prisma :
 *   unicité → 409 (MySQL 1062 / PG 23505) ; clé étrangère → 400
 *   (MySQL 1452 / PG 23503) ; ligne absente → 404 (P2025).
 */
final class Db
{
    private static ?\PDO $pdo = null;
    private static ?string $driver = null;

    public static function pdo(): \PDO
    {
        if (self::$pdo !== null) {
            return self::$pdo;
        }

        $url = Env::require('database_url');
        $parts = parse_url($url);
        if ($parts === false || empty($parts['host']) || empty($parts['user'])) {
            throw new \RuntimeException('database_url illisible (schema://user:pass@host:port/base attendu)');
        }

        $scheme = strtolower((string) ($parts['scheme'] ?? 'mysql'));
        $host = (string) $parts['host'];
        $dbname = isset($parts['path']) && ltrim($parts['path'], '/') !== '' ? ltrim($parts['path'], '/') : 'mysql';
        $user = rawurldecode((string) $parts['user']);
        $pass = isset($parts['pass']) ? rawurldecode((string) $parts['pass']) : '';

        if ($scheme === 'postgres' || $scheme === 'postgresql' || $scheme === 'pgsql') {
            // Fallback Aiven PostgreSQL : piloter en pgsql (sslmode de l'URL,
            // défaut require). Un DSN mysql vers un port PostgreSQL pend
            // jusqu'au timeout de connexion (symptôme observé en production).
            self::$driver = 'pgsql';
            $query = [];
            if (isset($parts['query'])) {
                parse_str((string) $parts['query'], $query);
            }
            $sslmode = (string) ($query['sslmode'] ?? 'require');
            $dsn = sprintf('pgsql:host=%s;port=%d;dbname=%s;sslmode=%s', $host, (int) ($parts['port'] ?? 5432), $dbname, $sslmode);
            $pdo = new \PDO($dsn, $user, $pass, [
                \PDO::ATTR_ERRMODE => \PDO::ERRMODE_EXCEPTION,
                \PDO::ATTR_EMULATE_PREPARES => false,
            ]);
            $pdo->exec("SET TIME ZONE 'UTC'");
        } else {
            self::$driver = 'mysql';
            $dsn = sprintf(
                'mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
                $host,
                isset($parts['port']) ? (int) $parts['port'] : 3306,
                $dbname
            );
            $pdo = new \PDO(
                $dsn,
                $user,
                $pass,
                [
                    \PDO::ATTR_ERRMODE => \PDO::ERRMODE_EXCEPTION,
                    \PDO::ATTR_EMULATE_PREPARES => false,
                    \PDO::MYSQL_ATTR_INIT_COMMAND => "SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci",
                ]
            );
            // Rendu déterministe des timestamps : toujours en UTC.
            $pdo->exec("SET time_zone = '+00:00'");
        }

        self::$pdo = $pdo;
        return $pdo;
    }

    /** Pilote courant ('pgsql' | 'mysql'), déduit du schéma de DATABASE_URL. */
    public static function driver(): string
    {
        if (self::$driver === null) {
            self::pdo();
        }
        return self::$driver ?? 'mysql';
    }

    /**
     * Quote un identifiant SQL (table/colonne) selon le pilote :
     * guillemets doubles en pgsql, backticks en mysql. Indispensable pour
     * les identifiants réservés ou mixtes (`_CategoryToCircuit`, `A`, `B`,
     * `key`…) — l'autre dialecte les lirait comme des littéraux chaîne.
     */
    public static function quoteIdent(string $ident): string
    {
        $q = self::driver() === 'pgsql' ? '"' : '`';
        return $q . str_replace($q, $q . $q, $ident) . $q;
    }

    public static function run(string $sql, array $params = []): \PDOStatement
    {
        $stmt = self::pdo()->prepare($sql);
        $stmt->execute($params);
        return $stmt;
    }

    /** Toutes les lignes (fetch associatif). */
    public static function all(string $sql, array $params = []): array
    {
        return self::run($sql, $params)->fetchAll(\PDO::FETCH_ASSOC);
    }

    /** Première ligne ou null. */
    public static function one(string $sql, array $params = []): ?array
    {
        $row = self::run($sql, $params)->fetch(\PDO::FETCH_ASSOC);
        return $row === false ? null : $row;
    }

    /** Première colonne de la première ligne. */
    public static function val(string $sql, array $params = []): mixed
    {
        $value = self::run($sql, $params)->fetchColumn();
        return $value === false ? null : $value;
    }

    /** Transaction (immuable si une exception est levée). */
    public static function transaction(callable $fn): mixed
    {
        $pdo = self::pdo();
        $pdo->beginTransaction();
        try {
            $result = $fn();
            $pdo->commit();
            return $result;
        } catch (\Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    /**
     * Mapping PDO → HTTP pour les erreurs connues. Retourne true si une
     * réponse a été émise (équivalent prismaErrorResponse).
     */
    public static function handleError(\Throwable $e): bool
    {
        if (!$e instanceof \PDOException) {
            return false;
        }
        $sqlstate = is_array($e->errorInfo) ? ($e->errorInfo[0] ?? null) : null;
        $mysqlCode = is_array($e->errorInfo) ? ($e->errorInfo[1] ?? null) : null;
        // PostgreSQL : 23505 = unicité, 23503 = clé étrangère.
        if ($sqlstate === '23505') {
            Http::conflict('Contrainte d\'unicité violée (' . self::uniqueTarget($e) . ')');
        }
        if ($sqlstate === '23503') {
            Http::badRequest('Référence invalide (clé étrangère)');
        }
        // MySQL 1062 = duplicate entry (contrainte d'unicité)
        if ($mysqlCode === 1062 || $sqlstate === '23000') {
            Http::conflict('Contrainte d\'unicité violée (' . self::uniqueTarget($e) . ')');
        }
        // MySQL 1452 = foreign key constraint fails
        if ($mysqlCode === 1452 || $sqlstate === '23000') {
            // Only treat as FK if not already handled as unique
        }
        if ($mysqlCode === 1452) {
            Http::badRequest('Référence invalide (clé étrangère)');
        }
        return false;
    }

    /** Colonne(s) en cause dans une violation d'unicité (message DETAIL). */
    private static function uniqueTarget(\PDOException $e): string
    {
        // MySQL: "Duplicate entry '...' for key '...'"
        if (preg_match("/for key '([^']+)'/", $e->getMessage(), $m)) {
            return $m[1];
        }
        // PostgreSQL fallback
        if (preg_match('/Key \(([^)]+)\)=/', $e->getMessage(), $m)) {
            return str_replace(', ', ', ', $m[1]);
        }
        return 'champ unique';
    }

    /** UUID v4 aléatoire (équivalent Prisma uuid()). */
    public static function uuid(): string
    {
        $bytes = random_bytes(16);
        $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
        $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($bytes), 4));
    }
}

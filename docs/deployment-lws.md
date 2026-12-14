# Déploiement — API PHP sur LWS Perso

Procédure de déploiement de l'**API PHP** (`php-api/`) sur l'hébergement
**LWS formule Perso**, sous le sous-domaine `https://api.wondertoursandservices.com`.

Le frontend Next.js est déployé séparément sur **Vercel**
(`https://wondertoursandservices.com`, cf. [`docs/deployment.md`](deployment.md)).
La base de données est **MySQL/MariaDB** (schéma Prisma `provider = "mysql"`,
PDO MySQL côté PHP) — le secret `DATABASE_URL` GitHub doit contenir une URL
`mysql://…` joignable **depuis le serveur LWS** (base LWS du même compte
recommandée).

**Stratégie** : l'API PHP (zéro dépendance, PDO MySQL) est déployée par FTP
(lftp) depuis GitHub Actions dans `api.wondertoursandservices.com/api/`
(racine FTP = racine du compte, document root du sous-domaine). Aucune
installation ni build n'est requis sur le serveur. Les migrations Prisma ne
sont plus appliquées par la CI (retirées le 24 nov. 2026) : appliquer le
schéma sur la base cible avant le premier déploiement (`bun run db:deploy`).

```
api.wondertoursandservices.com/   (racine FTP = racine du compte)
├── .htaccess            (URLs propres, 404 — document root du sous-domaine)
├── api/                 ← php-api/ (API REST)
│   ├── .htaccess        RewriteBase /api/ → index.php (front controller)
│   ├── index.php        routeur : dispatch vers handlers/
│   ├── handlers/        AuthApi, PublicApi, DashboardApi, Crud… (39 routes)
│   ├── lib/             Db (PDO), Auth/JWT, Validator, Env, External (Resend/DeepL/imgBB)
│   └── config.local.php secrets du serveur (généré par la CI, jamais commité)
└── uploads/             médiathèque locale (fallback si IMGBB_API_KEY absente)
```

- **Base de données** : MySQL/MariaDB via le secret `DATABASE_URL`
  (`mysql://utilisateur:motdepasse@hôte:3306/base`). Le PHP construit son DSN
  PDO MySQL à partir de cette URL (`php-api/lib/Db.php`) : un hôte mort ou un
  mauvais schéma donne des 500 sur tous les endpoints BDD (les endpoints de
  validation, eux, répondent 400). Le schéma est géré par **Prisma** ; le PHP
  ne fait aucune migration.
- **Sessions** : JWT HS256 dans le cookie `wt_session`, signé avec le même
  `AUTH_SECRET` que le frontend Vercel — les sessions sont compatibles entre
  les deux stacks (proxy Vercel → même origine côté navigateur).
- **Config serveur** : `php-api/config.local.php` (perms 600, gitignoré),
  généré depuis les secrets GitHub à chaque déploiement et uploadé par FTP.

## 1. Mise en place initiale (une seule fois)

### 1.1 PHP

Sélectionner **PHP 8.1 minimum** (8.3 recommandé — le code utilise des types
de retour `never`) dans LWS Panel. Vérifications ponctuelles possibles avec
`php-api/test-connexion.php` : l'uploader via le gestionnaire de fichiers,
l'ouvrir dans le navigateur (affiche version PHP, `pdo_pgsql`, ping TCP et
requête SQL vers Aiven), puis **le supprimer**.

### 1.2 Secrets GitHub

Dépôt GitHub → *Settings → Secrets and variables → Actions* :

| Secret | Requis | Rôle |
|--------|--------|------|
| `FTP_HOST` / `FTP_USER` / `FTP_PASSWORD` | ✅ | accès FTP LWS (identifiants LWS Panel) |
| `DATABASE_URL` | ✅ | URI Aiven (`postgresql://…?sslmode=require`) |
| `AUTH_SECRET` | ✅ | secret JWT — **le même que Vercel** (sessions compatibles) |
| `APP_URL` | ✅ | `https://wondertoursandservices.com` — base des liens emails |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | ✅ | login admin (smoke + login) |
| `EDITOR_EMAIL` / `EDITOR_PASSWORD` | ⚪ | checks éditeur du smoke |
| `RESEND_API_KEY` | ⚪ | emails transactionnels (sinon silencieusement ignorés) |
| `DEEPL_API_KEY` | ⚪ | bouton « Traduire » du dashboard (sinon `503`) |
| `IMGBB_API_KEY` | ⚪ | médiathèque distante (sinon dépôt local `uploads/`) |

Sans les secrets requis, le workflow échoue volontairement à la première étape
avec la liste exacte des manquants.

### 1.3 Base de données — migration Aiven PostgreSQL → MySQL LWS

État actuel : la production tourne sur **Aiven PostgreSQL** (le PHP
`php-api/lib/Db.php` pilote les deux dialectes). Le schéma Prisma de
référence (`prisma/schema.prisma`, provider mysql, migration
`20261124000000_mysql_init`) décrit la cible MySQL. La CI ne rejoue
**pas** `prisma migrate deploy` (retiré) : le schéma et les données se
transfèrent une fois, manuellement, puis le déploiement ne fait que
régénérer `config.local.php` depuis les secrets et uploader le code.

Procédure de bascule (détail dans `scripts/migrate-postgres-to-mysql.ts`) :

1. **Panneau LWS** : créer une base MySQL + un utilisateur dédié ;
   noter l'hôte indiqué par le panneau.
2. **Schéma** : la base LWS n'est en général **pas joignable directement**
   depuis une machine externe (`P1001: Can't reach database server` —
   accès distant fermé/IP non autorisée, comportement habituel LWS) :
   passer par **phpMyAdmin**. Importer le SQL du schéma dans la base
   cible, au choix :
   - le fichier du dépôt `prisma/migrations/20261124000000_mysql_init/migration.sql`
     (celui qu'exécute la CI sur MySQL éphémère) ;
   - ou sa régénération Prisma 7 :
     `bunx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script`
     (`--to-schema-datamodel` n'existe plus en Prisma 7).
   La voie directe (`DATABASE_URL=mysql://… bun run db:deploy`) ne
   fonctionne que si le panneau LWS autorise explicitement les
   connexions distantes depuis votre IP.
3. **Données** (les deux chemins vérifient les compteurs par table) :
   - via fichier (voie LWS normale) : `bun scripts/migrate-postgres-to-mysql.ts --sql=/tmp/donnees-lws.sql`
     puis import du fichier dans phpMyAdmin (schéma préalable requis) ;
   - direct si la base est joignable : `TARGET_DATABASE_URL=mysql://… bun scripts/migrate-postgres-to-mysql.ts --import --force`
     (vide la cible puis insère tout, jointure circuits↔catégories incluse).
   - `--dry-run` (lecture seule) : compteurs source pour comparer.
4. **Ne pas relancer `bun run db:seed`** sur la cible : il réécrirait les
   paramètres (contact, localisation…) avec les valeurs statiques et
   créerait des comptes en double — les comptes migrés gardent leurs
   mots de passe hashés.
5. **Secret GitHub** `DATABASE_URL` → URL MySQL LWS
   (`mysql://user:pass@hote:3306/base`). `AUTH_SECRET` inchangé : les
   sessions restent valides.
6. **Redéployer l'API** : Actions → *Deploy PHP API LWS* → Run workflow
   (régénère `config.local.php` depuis les secrets ; le smoke de
   production intégré valide le contrat complet).
7. **Valider** : login dashboard, circuits publiés, formulaire de
   contact (crée une demande), paramètres + carte, réservation test.
8. **Retour arrière** : remettre l'ancien secret PostgreSQL Aiven et
   relancer le workflow — la base Aiven reste intacte non touchée
   pendant toute la migration.

## 2. Déploiement automatique (GitHub Actions)

`.github/workflows/deploy-lws.yml` se déclenche :

- **automatiquement** : quand la CI est verte sur `master` (déclencheur
  `workflow_run`) — les runs de CI des PR ne déploient jamais ;
- **manuellement** : onglet *Actions → Deploy PHP API LWS → Run workflow*.

Ordre des étapes :

1. vérification des secrets (liste ci-dessus) ;
2. `prisma migrate deploy` sur Aiven — **toujours en premier** ;
3. génération de `php-api/config.local.php` depuis les secrets
   (`php php-api/scripts/gen-config-local.php`, perms 600) ;
4. upload **API** : `lftp mirror -R --delete php-api/ → htdocs/api.wondertoursandservices.com/api/`
   (exclus les outils de dev : `router-dev.php`, `test-connexion.php`,
   `config.example.php`, `scripts/`) ;
5. smoke de l'API en production : `SMOKE_API_ONLY=1 bash scripts/smoke-api.sh https://api.wondertoursandservices.com` ;
6. nettoyage des fichiers sensibles du runner (`.env`, `config.local.php`,
   `~/.netrc`).

Les identifiants FTP ne figurent jamais en clair : lftp lit `~/.netrc` (perms
600, `umask 077`).

## 3. Premier déploiement / procédure manuelle (repli FTP)

Si les secrets ne sont pas encore créés (ou pour un déploiement hors CI), la
même chaîne s'exécute localement :

```bash
bun install
bun run db:deploy                      # 1. migrations Aiven
php php-api/scripts/gen-config-local.php   # 2. config.local.php depuis .env
# 3. Upload (lftp) — identifiants via ~/.netrc (jamais en ligne de commande)
lftp "ftp://$FTP_HOST" <<'LFTP'
set net:timeout 45
set net:max-retries 5
set ftp:ssl-allow true
set ssl:verify-certificate no
set ftp:ignore-pasv-address yes
debug 3
mirror -R --delete --parallel=2 --verbose=2 -X router-dev.php -X test-connexion.php -X config.example.php -X scripts/ -X scripts/* php-api/ htdocs/api.wondertoursandservices.com/api/
quit
LFTP

# 4. Vérification
SMOKE_API_ONLY=1 bash scripts/smoke-api.sh https://api.wondertoursandservices.com
```

Sans lftp : uploader le contenu de `php-api/` via le gestionnaire de fichiers
LWS (même structure, sous `public_html/api/`).

## 4. Rôle des `.htaccess`

**`public_html/api/.htaccess`** (issu de `php-api/.htaccess`) :

- `RewriteBase /api/`, refus (`[F]`) des fichiers de config/outils
  (`config.local.php`, `config.example.php`, `router-dev.php`, `test-connexion.php`),
  et toute requête qui n'est pas un fichier existant sert `index.php`.

## 5. Vérification

- **Smoke complet** : `SMOKE_API_ONLY=1 bash scripts/smoke-api.sh https://api.wondertoursandservices.com` — une quarantaine de vérifications : endpoints publics, écritures (contact, réservation), auth admin/éditeur, 401/403, CRUD, rôles. La purge des lignes de test utilise `psql` depuis la machine qui exécute le script (le `.env` doit donc contenir un `DATABASE_URL` joignable — Aiven l'est).
- **Frontend** : `https://wondertoursandservices.com` (Vercel) — le proxy `/api/*` redirige vers l'API LWS.

## 6. Mises à jour et retour arrière

- **Mise à jour** : merger vers `master` → CI → déploiement automatique. Une
  migration de schéma est appliquée par l'étape 2 **avant** l'upload du nouveau code.
- **Retour arrière** : `git revert <commit>` sur `master` → push → la CI
  redéploie l'état précédent. Le schéma n'étant jamais dégradé automatiquement,
  une migration passée reste en place (à n'annuler qu'avec une migration inverse
  explicite).

## 7. Domaine et SSL

- Pointer le domaine `wondertoursandservices.com` vers Vercel (DNS ou CNAME).
- Créer le sous-domaine `api.wondertoursandservices.com` vers LWS (DNS A ou CNAME).
- **Certificats** : Vercel gère automatiquement le SSL pour le domaine principal.
  LWS Panel → SSL/Let's Encrypt (AutoSSL) émet un certificat pour le sous-domaine `api.`
- Le cookie `wt_session` est `Secure` en production (`app_url` en https).
- `sameSite=lax` : les requêtes API passent par le proxy Vercel (même origine
  côté navigateur) — le cookie est envoyé avec chaque requête.
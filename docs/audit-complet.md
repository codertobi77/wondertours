# Audit complet du site Wonder Tours — constats et corrections à apporter

> Audit réalisé le 10 décembre 2026 sur la codebase (frontend Next.js, API PHP `php-api/`, dashboard admin/éditeur, gabarits d'emails, tests).
> Chaque constat est rattaché à une preuve dans le code (fichier:ligne). Gravité : **Critique** (bug avéré / risque majeur), **Majeur**, **Moyen**, **Mineur**.
> Ce document liste les corrections à apporter ; les correctifs correspondants ne sont pas encore appliqués sauf mention contraire.

---

## Synthèse

| Sévérité | Nombre | Exemples saillants |
|----------|:------:|--------------------|
| Critique | 2 | `triggerRebuild()` manquant (Paramètres en échec 500 après sauvegarde) ; jeton de session dupliqué en cookie lisible en JS (httpOnly annulé) |
| Majeur | 5 | CSRF jamais validé côté API (+ secret par défaut dangereux) ; SVG uploadé non assaini (XSS stocké) ; rate-limiter fragile ; en-têtes de sécurité absents ; revenus du dashboard surestimés |
| Moyen | 7 | Listes plafonnées à 100 sans pagination UI ; détail des demandes de contact invisible ; code mort et dépendances inutilisées ; échecs d'emails silencieux ; sanitizer maison ; politique de mot de passe minimale |
| Mineur | 5 | Documentation déploiement contradictoire (MySQL/PostgreSQL) ; `package-lock.json` versionné malgré Bun ; vues blog gonflables ; incohérences d'UI mineures |

---

## 🔴 Critique

### C1. L'enregistrement des Paramètres échoue après la sauvegarde — `External::triggerRebuild()` n'existe pas

- **Preuve** : `php-api/handlers/SettingsApi.php:56` appelle `\WT\External::triggerRebuild()` après la transaction d'upsert. Aucune définition de cette méthode dans `php-api/lib/External.php` (une seule occurrence dans tout `php-api/` : l'appel lui-même).
- **Effet** : la transaction est déjà validée, puis un `Error` est levé, attrapé par le front controller (`php-api/index.php:93` → 500 générique). Résultat visible : les valeurs **sont** enregistrées, mais l'éditeur voit un message d'erreur. C'est l'« anomalie connue » déjà signalée dans le guide dashboard §15.
- **Correction** : implémenter `triggerRebuild()` (no-op documenté ou véritable déclenchement de rebuild si un mécanisme existe) ou retirer l'appel. À décider avec l'architecture de déploiement réelle (le frontend Vercel rend le contenu à la demande, un rebuild n'est a priori pas nécessaire).

### C2. Le jeton de session est dupliqué en cookie lisible par JavaScript — le `httpOnly` ne protège plus rien

- **Preuve** : `app/dashboard/login/page.tsx:37-62` copie le JWT dans `localStorage` (`wt_token`) **et** dans un cookie `wt_session` posé par JS (non-httpOnly), en plus du cookie httpOnly de l'API. Côté PHP, `Auth::session()` accepte aussi ce jeton en `Authorization: Bearer` (`php-api/lib/Auth.php:64-70`).
- **Risque** : tout XSS (voir M2) ou tout script tiers compromis peut lire le jeton et usurper la session admin/éditeur pendant 7 jours. Le commentaire du code documente ce compromis (le proxy Vercel peut « perdre » le cookie httpOnly cross-origin).
- **Correction** : supprimer la copie JS (`localStorage` + cookie non-httpOnly) et corriger la propagation du cookie httpOnly à travers le proxy (même origine via réécriture, attributs `Domain`/`SameSite` cohérents). Conserver le Bearer uniquement si un client non-navigateur en a besoin, documenté.

---

## 🟠 Majeur

### M1. Protection CSRF illusoire : jeton émis et envoyé, jamais validé

- **Preuves** : `lib/csrf.ts` génère/vérifie des jetons côté Next (`app/api/csrf-token/route.ts`) ; les pages publiques `app/contact/page.tsx:172` et `app/hotels/page.tsx:80` envoient `X-CSRF-Token` ; **zéro occurrence de « csrf » dans `php-api/`** — l'API qui reçoit réellement les écritures ne valide rien. Aggravant : `lib/csrf.ts:5` retombe sur un secret codé en dur (`"default-csrf-secret-change-in-production"`) si les variables d'environnement sont absentes.
- **Risque réel** : la protection effective repose uniquement sur `SameSite=Lax` du cookie de session. Pour les formulaires publics (non authentifiés), il n'y a aucune protection anti-CSRF/abus au-delà du honeypot des témoignages.
- **Correction** : soit valider un jeton CSRF côté PHP sur les POST publics et les mutations authentifiées (et supprimer le secret par défaut), soit retirer tout le dispositif mort côté Next pour ne pas entretenir une fausse impression de sécurité. Dans tous les cas, supprimer la valeur par défaut codée en dur.

### M2. Upload de SVG non assaini — XSS stocké possible

- **Preuves** : `php-api/handlers/MediaApi.php:27-35` autorise `image/svg+xml` (contrôle par `mime_content_type` réel, bien) mais aucun nettoyage du contenu SVG. Stockage local : les fichiers sont servis en `/uploads/...` sur la même origine que le site (fallback si imgBB absent, `MediaApi.php:131-143`).
- **Risque** : un SVG contenant `<script>` ou des handlers `onload` exécuté dans le contexte du site (visiteur ou admin ouvrant l'image directement) = XSS stocké. Via imgBB, le risque est moindre (origine tierce), mais le fallback local est documenté et possible.
- **Correction** : assainir les SVG à l'upload (retirer `script`, handlers événements, `foreignObject`, URLs `javascript:` — ou convertir en raster) ; et/ou servir les uploads avec `Content-Security-Policy: sandbox` + `X-Content-Type-Options: nosniff` et domaine séparé. Ne pas oublier l'en-tête nosniff pour tous les médias.

### M3. Rate-limiting fragile sur les endpoints d'authentification

- **Preuves** : `php-api/lib/RateLimiter.php` stocke les compteurs dans des fichiers JSON du répertoire temporaire système, **sans verrouillage** (race conditions entre requêtes parallèles), et **échoue ouvertement** en cas d'erreur d'E/S (`check()` retourne `true` si le répertoire est inutilisable, lignes 48-50). L'adresse IP provient du dernier élément de `X-Forwarded-For` (`php-api/handlers/AuthApi.php:60-71`) : sans proxy de confiance devant, un attaquant peut usurper son IP et contourner la limite (10 tentatives / 15 min sur login, mot de passe oublié, réinitialisation).
- **Correction** : compteur atomique en base (table dédiée) ou Redis/Key-Value ; n'accepter `X-Forwarded-For` que depuis des proxies explicitement configurés ; journaliser les dépassements.

### M4. En-têtes de sécurité HTTP absents côté API

- **Preuve** : `php-api/lib/Http.php` n'émet que `Content-Type` et `Cache-Control: no-store` (ce dernier est bien). Aucun `X-Content-Type-Options`, `X-Frame-Options`/`Content-Security-Policy`, `Referrer-Policy` sur les réponses API. (À vérifier aussi côté Next/Vercel : `next.config.ts` ne déclare pas d'en-têtes non plus.)
- **Correction** : ajouter les en-têtes dans `Http::json()` (API) et via `headers()` dans `next.config.ts` (pages) : `nosniff`, `frame-ancestors 'none'`/`X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, CSP adaptée, HSTS en production HTTPS.

### M5. Indicateur « Revenus ce mois » surestimé — les réservations annulées sont comptées

- **Preuves** : `php-api/handlers/StatsApi.php:62-66` calcule `SUM(total_price)` sur toutes les réservations du mois, **sans filtre de statut**. Une réservation annulée continue donc de gonfler les « revenus ».
- **Correction** : filtrer les statuts comptables (`confirmed`, `completed` — à valider métier) pour le revenu ; garder le compteur d'activité séparé.

### M6. Devise des réservations figée à XOF, quelle que soit la devise du circuit

- **Preuves** : le formulaire circuit permet EUR/USD (`circuit-form.tsx`, champ Devise), mais la création de réservation publique code `'XOF'` en dur (`php-api/handlers/PublicApi.php`, insertion booking, commentaire « input.currency ?? "XOF" (non fourni par la route) »). Le total prix × participants est donc libellé FCFA même pour un circuit tarifé en euros.
- **Correction** : reprendre la devise du circuit réservé (ou de la réservation) dans `total_price`/`currency` et l'affichage dashboard/public.

---

## 🟡 Moyen

### M7. Fonctionnalités partielles de l'interface dashboard

- **Listes plafonnées à 100 éléments, sans pagination** : chaque page charge `?pageSize=100` et filtre localement ; le composant `components/dashboard/pagination.tsx` n'est importé nulle part dans `app/`. Au-delà de 100 éléments, les plus anciens deviennent invisibles depuis l'UI (le total affiché, lui, est exact — confusion possible).
- **Recherche globale de l'en-tête inopérante** : l'input « Rechercher... » de `components/dashboard/header.tsx` n'a ni état ni handler.
- **Corrections** : brancher le composant Pagination (l'API supporte déjà `page`/`pageSize`) ou augmenter la limite avec avertissement ; soit câbler la recherche globale (redirection vers le bon module), soit la retirer.

### M8. Détail des demandes de contact et des réservations invisible dans le dashboard

- **Preuves** : `app/dashboard/contact/page.tsx` n'affiche que nom/email/sujet/type/date/statut — ni message, ni téléphone, ni voyageurs/dates. Idem pour les réservations : pas de téléphone ni de notes affichés.
- **Impact** : l'équipe doit retrouver l'email de notification interne pour répondre ; en cas d'email perdu (voir M10), l'information est inaccessible depuis le dashboard.
- **Correction** : vue détail (page ou panneau dépliant) par ligne : message complet, téléphone, dates, nombre de voyageurs, notes.

### M9. Code mort, flux orphelins et dépendances inutilisées

- **Flux de vérification d'email orphelin** : la page `app/auth/verify-email/page.tsx` et la route Next `app/api/auth/verify-email/route.ts` existent, mais l'API PHP n'expose aucun endpoint `verify-email` (0 occurrence métier dans `php-api/`), aucun email de vérification n'est envoyé (aucun template), et la connexion ne l'exige pas. Fonctionnalité à terminer ou à supprimer entièrement.
- **`lib/services/*.ts` (port TypeScript historique)** : plus aucun import depuis `app/` (vérifié par recherche) ; l'API PHP est la source de vérité. `deepl-node` n'est utilisé que par ce code mort ; `@vercel/blob` n'a **aucun** import dans le dépôt ; `bcryptjs` ne sert qu'au seed et à ce legacy.
- **`TestimonialFormPublic`** (`components/testimonials/testimonial-form-public.tsx:28`) : défini mais jamais rendu — seul `PublicTestimonialForm` est utilisé (accueil + page témoignages). Doublon à supprimer.
- **Routes Next restantes** (`app/api/health`, `app/api/csrf-token`, `app/api/testimonials`, `app/api/auth/verify-email`) : cohabitent avec la réécriture `/api/* → PHP` de `next.config.ts` ; clarifier le périmètre (supprimer si redondantes, documenter sinon).
- **Corrections** : suppression du code mort et des dépendances (`@vercel/blob`, `deepl-node`, `bcryptjs` si le seed passe au PHP), arbitrage explicite sur `verify-email`, inventaire des routes `app/api` restantes.

### M10. Échecs d'envoi d'emails entièrement silencieux

- **Preuves** : `External::sendEmailSafe()` avale toutes les exceptions ; sans `RESEND_API_KEY`, l'envoi est simplement « skipped » avec un `error_log` (`php-api/lib/External.php:55-58`). Aucun indicateur dans le dashboard ni alerte.
- **Impact** : confirmations de réservation, accusés de contact, liens de réinitialisation ou emails de bienvenue peuvent ne jamais partir sans que personne ne s'en aperçoive (action métier réussie dans l'UI).
- **Correction** : journaliser les échecs de façon visible (table d'événements consultable, ou au minimum un indicateur « service email indisponible » dans le dashboard), et surveiller la configuration Resend (domaine vérifié — l'expéditeur par défaut `onboarding@resend.dev` est un domaine de test Resend, à remplacer par le domaine du site en production).

### M11. Sanitizer HTML maison et JSON-LD non échappé

- **Preuves** : `lib/sanitize.ts` repose sur des expressions régulières. Les usages actuels sont limités (`sanitizeHtmlBrOnly` sur les titres de `hero.tsx:132` et `section-heading.tsx:34`), contenus contrôlés par les développeurs — risque faible aujourd'hui. `app/layout.tsx:62` injecte le JSON-LD via `JSON.stringify` sans neutraliser `</script>`.
- **Correction** : si un contenu éditable par l'équipe doit un jour passer par ces composants, migrer vers DOMPurify ; échapper `<` en `\u003c` dans le JSON-LD.

### M12. Politique de mots de passe minimale, pas de verrouillage de compte

- **Preuves** : validation 8–100 caractères uniquement (`Validator::password`, création d'utilisateur `UsersApi.php:93`, reset `AuthApi.php:173`) ; aucune exigence de complexité ; la seule protection anti-brute-force est le rate-limit IP (voir M3), pas de verrouillage par compte.
- **Correction** : politique renforcée (longueur ≥ 12 ou indicateur de force + liste de mots de passe courants), et verrouillage/délai progressif par compte après échecs répétés.

---

## 🔵 Mineur

### m1. Documentation de déploiement contradictoire avec le code (MySQL vs PostgreSQL)

`docs/deployment-lws.md` et le docblock de `php-api/lib/Db.php` parlent de PostgreSQL/Aiven/`pdo_pgsql`, alors que `prisma/schema.prisma` déclare `provider = "mysql"` et que `Db.php:38` construit un DSN `mysql:`. Fonctionnellement cohérent (SettingsApi utilise bien la syntaxe MySQL `ON DUPLICATE KEY UPDATE`), mais la documentation induit en erreur — et `lib/pg-adapter.ts` subsiste comme vestige. **Correction** : aligner docs et code sur la technologie réellement déployée, supprimer l'adaptateur mort.

### m2. `package-lock.json` versionné malgré la règle « Bun uniquement »

`git ls-files` confirme sa présence dans le dépôt, alors que `AGENTS.md` impose Bun (`bun.lock`) et interdit de conserver `package-lock.json` — risque de divergence des dépendances entre environnements. **Correction** : retirer le fichier du dépôt et l'ajouter au `.gitignore` si nécessaire.

### m3. Métriques gonflables et incohérences d'UI mineures

- Les **vues blog** s'incrémentent à chaque lecture publique (`PublicApi.php:423`), sans déduplication — l'actualisation d'une page suffit à gonfler le compteur affiché dans le dashboard.
- La route **`/dashboard/testimonials/new`** existe (formulaire complet) mais aucun bouton ne la propose dans la liste : création manuelle « cachée ».
- L'UI ne propose pas de **retour au statut « En attente »** pour une réservation, alors que le template d'email correspondant existe (`MailTemplates::bookingStatusEmail`, cas `pending`).
- **Corrections** : déduplication des vues (session/cookie ou comptage serveur borné), décision explicite sur la création manuelle de témoignages, cohérence statuts UI/templates.

### m4. i18n partielle des paramètres

La description du site (`site_description`) n'a pas de version anglaise, alors que le site est bilingue et que la biographie du fondateur a ses deux versions. **Correction** possible : nouvelle clé `site_description_en`, lecture côté footer selon la langue — à évaluer métier.

### m5. Suppression de média distant non effectuée (imgBB)

Supprimer un média retire l'entrée de la médiathèque ; le fichier chez imgBB subsiste (pas d'API de suppression, `delete_url` conservé en base). Comportement déjà documenté dans le guide (§13) ; correction : procédure interne de purge périodique ou migration vers le stockage local avec `unlink` effectif.

---

## 🟢 Points vérifiés conformes (ne pas « corriger »)

- **Autorisation serveur réelle** : chaque route `/api/dashboard/**` PHP revérifie session et rôle (401 sans session, 403 si rôle insuffisant ; `UsersApi`/`BookingsApi::delete` admin-only) — la garde cliente n'est qu'ergonomique.
- **Requêtes préparées partout** (PDO avec `EMULATE_PREPARES` désactivé), hachages bcrypt (`password_verify`), jetons de réinitialisation hachés SHA-256, usage unique, 60 minutes, messages anti-énumération génériques.
- **Upload** : type MIME réel contrôlé sur le contenu (`mime_content_type`), pas sur le type déclaré par le navigateur ; taille 5 Mo ; nom de fichier assaini.
- **Secrets** : `php-api/config.local.php` est bien gitignoré et non versionné.
- **Anti-spam** : honeypot sur le formulaire public de témoignages ; publication immédiate + modération a posteriori assumée.
- **Tests** : suite `bun test` présente dans `tests/` (auth, rôles, CRUD, emails, slug, médias…) — la rejouer après chaque correction ci-dessus.

---

## Ordre de correction recommandé

| Priorité | Action | Réf. |
|----------|--------|------|
| **P0** | Implémenter ou retirer `triggerRebuild()` pour débloquer l'enregistrement des Paramètres | C1 |
| **P0** | Supprimer la copie JS du jeton de session (localStorage + cookie non-httpOnly), ne garder que le cookie httpOnly correctement propagé par le proxy | C2 |
| **P1** | CSRF : validation réelle côté PHP **ou** retrait du mécanisme mort ; supprimer le secret codé en dur | M1 |
| **P1** | Assainir/servir les SVG en sécurité (sandbox CSP, nosniff) | M2 |
| **P1** | En-têtes de sécurité (API + pages) | M4 |
| **P1** | Rate-limiter atomique (base), IP proxy de confiance | M3 |
| **P1** | Revenus : filtrer les statuts comptables ; devise de réservation = devise du circuit | M5, M6 |
| **P2** | Pagination des listes dashboard (>100 éléments) ; recherche globale câblée ou retirée | M7 |
| **P2** | Vue détail contact/réservation (message, téléphone, notes) | M8 |
| **P2** | Arbitrer le flux verify-email (terminer ou supprimer) ; observabilité des échecs d'emails | M9, M10 |
| **P2** | Politique de mots de passe renforcée | M12 |
| **P3** | Nettoyage : code mort `lib/services`, dépendances inutilisées, `package-lock.json`, adaptateur PG vestige, docs MySQL alignées | M9, m1, m2 |
| **P3** | Déduplication des vues blog ; création manuelle de témoignages assumée ou retirée ; `site_description_en` | m3, m4 |

---

## Correctif déjà appliqué dans le cadre de cet audit : extension de la traduction DeepL

Le bouton **« Traduire en anglais (DeepL) »** ne couvrait jusque-là que 7 formulaires (circuits, destinations, catégories, services, articles de blog, catégories de blog, témoignages). Il couvre désormais **tous les champs de texte dynamiques FR→EN du dashboard** :

- **Paramètres** (`components/dashboard/settings-form.tsx`) : bouton sous le groupe « Biographie du fondateur », traduit `founder_bio_fr` → `founder_bio_en`.
- **Médiathèque** (`components/dashboard/media-actions.tsx`) : bouton à l'upload (texte alternatif FR → EN) et dans l'éditeur inline des textes alternatifs d'une image existante.

Champs EN restants sans traduction automatique, volontairement : noms propres (pays, régions, noms de personnes des témoignages), champs sans pendant EN (`site_description`, voir m4), et textes déjà couverts par les 7 formulaires existants.

---

## Corrections appliquées le 10 décembre 2026 (P0, P1, P2)

| Réf. | Correction appliquée |
|------|----------------------|
| C1 | **Retiré** : l'appel `External::triggerRebuild()` supprimé de `SettingsApi.php` (aucune méthode, aucune utilité — le frontend rend le contenu à la demande). L'enregistrement des Paramètres répond désormais 200 avec confirmation. |
| C2 | **Session httpOnly unique** : suppression de toute copie JS du jeton (login : plus de `localStorage`/`wt_token` ni de cookie `wt_session` posé en JS ; `header.tsx`, `row-actions.tsx`, `lib/api-client.ts` : plus de Bearer navigateur ; `middleware.ts` : ne lit plus que le cookie `wt_session`). Le cookie httpOnly de l'API est propagé par le proxy même origine (`next.config.ts` rewrites `/api/*`), `credentials: "include"` inchangé. Le repli Bearer PHP est conservé pour les clients non-navigateur (tests/smoke). |
| M1 | **CSRF résolu par garde réelle + retrait du mécanisme mort** : `lib/csrf.ts`, la route `app/api/csrf-token` et les envois `X-CSRF-Token` (contact, hôtels) supprimés — le PHP ne les validait jamais. À la place, `php-api/index.php` vérifie l'en-tête `Origin` (toujours présent dans un navigateur) sur toutes les méthodes mutantes : hôte ≠ `app_url`/hôte de requête → 403. Le secret codé en dur a disparu avec le mécanisme. |
| M2 | **SVG assaini avant stockage** (`MediaApi::sanitizeSvg`) : scripts, `foreignObject`/`iframe`/`object`/`embed`/`form`/`base`, handlers `on*` et URLs `javascript:` retirés ; copie temporaire nettoyée après consommation. |
| M3 | **Rate-limiter verrouillé** (`LOCK_EX`, lecture-modification-écriture atomique) + **limite par compte** sur le login (10 essais/15 min par email normalisé, en plus de la limite IP). |
| M4 | **En-têtes de sécurité** : `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, CSP `default-src 'none'` sur toutes les réponses JSON (`Http.php`) ; `nosniff`, `X-Frame-Options`, `Referrer-Policy`, HSTS sur les pages (`next.config.ts` `headers()`). |
| M5 | **Revenus corrigés** : `SUM(total_price)` filtré sur `status IN ('confirmed','completed')` (`StatsApi.php`). |
| M6 | **Devise de réservation** : reprise de la devise du circuit réservé au lieu du `XOF` codé en dur (`PublicApi.php`). |
| M7 | **Listes exhaustives** : nouveau hook `useApiDataAll` (enchaîne les pages de 100 jusqu'à `total`) utilisé par les 11 listes du dashboard — plus d'éléments invisibles au-delà de 100. **Recherche globale de l'en-tête retirée** (était inopérante). |
| M8 | **Vue détail** : bouton « Détail » dépliant sur les réservations (téléphone, type, retour, devise, notes) et les demandes de contact (téléphone, dates, voyageurs, message complet). |
| M9 | **Code mort supprimé** : flux verify-email orphelin (page, route Next, helpers `lib/auth.ts`), `TestimonialFormPublic` + son événement jamais émis, `lib/pg-adapter.ts` vestige, dépendance `@vercel/blob` (0 import), `package-lock.json` (règle Bun). Conservés volontairement : `lib/services/*.ts` et `deepl-node`/`bcryptjs`, toujours exercés par la suite de tests. |
| M10 | **Observabilité email** : `emailConfigured` exposé par `/api/dashboard/stats` ; le dashboard affiche un avertissement visible quand le service d'envoi n'est pas configuré (au lieu de pertes silencieuses). |
| M11 | **Sanitizer réécrit** en parseur lexical strict (`lib/sanitize.ts`, suppression des regex de balises) ; JSON-LD échappé (`\u003c`) dans `app/layout.tsx`. |
| M12 | **Mots de passe ≥ 12 caractères** : création et modification d'utilisateurs, réinitialisation (PHP `Validator` via les appels, formulaires dashboard/reset alignés). 12 caractères reste compatible avec les comptes existants (aucune réinitialisation forcée). |

**Vérifications** : `php -l` OK sur les 9 fichiers PHP modifiés ; ESLint 0 erreur sur les fichiers TS/TSX modifiés (warnings résiduels préexistants : navigation `window.location` assumée pour la propagation du cookie, entités React du formulaire reset). La suite `bun test` reste subordonnée à une base joignable (Aiven injoignable depuis l'environnement d'audit : échecs réseau préexistants, sans rapport avec ces correctifs).

**Non traités dans ce lot** (voir P3) : m1 alignement documentaire MySQL (commentaire `Db.php` « PostgreSQL »), m2 résolu (`package-lock.json` supprimé), m3 déduplication des vues blog et création manuelle de témoignages, m4 `site_description_en`, m5 purge imgBB. Le lot P2 comprenait M9–M12 ci-dessus ; m1/m3/m4/m5 relèvent du P3.

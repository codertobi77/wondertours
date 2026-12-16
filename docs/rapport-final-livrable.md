# Rapport final de livraison — Site Wonder Tours and Services

> **Projet** : site vitrine bilingue (FR/EN) de l'agence Wonder Tours and Services (Ouidah, Bénin) — [www.wondertoursandservices.com](https://www.wondertoursandservices.com)
> **Date** : 16 décembre 2026 (édition révisée — intègre les implémentations des 10–16 décembre : console de supervision, publication immédiate des témoignages, templates d'emails localisés alimentés par les paramètres en base) · **Version livrée** : `master` (dépôt `github.com/codertobi77/wondertours`, public)
> **Objet du document** : périmètre livré, architecture, inventaire des intégrations tierces utilisées dans le code, et **coûts à la charge du client** (hébergement LWS Perso pris pour 1 an, services gratuits sous seuils, coûts déclenchés par la croissance du trafic).
> Tarifs fournisseurs relevés le 10/12/2026 sur leurs pages officielles (resend.com/pricing, vercel.com/pricing, aiven.io/pricing, lws.fr) — les montants exacts des abonnements existants se vérifient dans les consoles/factures de chaque fournisseur.

---

## 1. Architecture livrée

```
Visiteur / Équipe
      │
      ▼
Vercel (frontend Next.js, www.wondertoursandservices.com)
  └── Page publique + dashboard ──/api/* (rewrite même origine)──┐
                                                                   ▼
                                        LWS Perso — api.wondertoursandservices.com (API PHP)
                                                                   │
                                          ┌────────────────────────┼─────────────────────────┐
                                          ▼                        ▼                         ▼
                                     Aiven PostgreSQL        Resend (emails)         DeepL / imgBB / Frankfurter
                                      (base de données)      (transactionnel)      (traduction, images, taux de change)
```

- **Frontend** : Next.js sur Vercel (plan Hobby), déploiement automatique à chaque push sur `master` (intégration native GitHub → Vercel, workflow `deploy-frontend.yml` de vérification).
- **API PHP** : hébergée sur le **sous-domaine LWS** (`api.wondertoursandservices.com`), déployée en continu par GitHub Actions (FTP) après chaque CI verte touchant le backend (`deploy-lws.yml`), avec smoke complet en production à chaque déploiement.
- **Base de données** : **Aiven PostgreSQL** (fallback actuel, schéma et données en place), la couche PHP étant bi-dialecte (PostgreSQL ou MySQL selon l’URL de connexion).
- **CI/CD** : GitHub Actions (lint, tests, build, lint PHP) — dépôt **public**, minutes Linux standard gratuites.

## 2. Fonctionnalités livrées

| Module | Contenu livré |
|---|---|
| Site public bilingue FR/EN | Accueil, circuits (filtres/pagination), séjours, hôtels, blog, témoignages, à propos, contact — données dynamiques de l’API avec contenus EN et replis FR |
| Dashboard (admin / éditeur / lecteur) | Statistiques, circuits, destinations, catégories, services, blog + catégories, témoignages (modération ; avis visiteurs **publiés immédiatement avec date du jour, sans vérification préalable** — badge « vérifié » informatif), réservations (statuts + email client), demandes de contact (+ **réponse directe par email** depuis le détail, traduction DeepL optionnelle), médiathèque (upload compressé, textes alternatifs), comptes utilisateurs (admin), paramètres du site, **console de supervision** (admin : jauges/statuts Resend, DeepL, domaine, imgBB, LWS, Vercel/Aiven) |
| Internationalisation | Tous les contenus dynamiques FR/EN (circuits, destinations, catégories, services, blog, témoignages, biographie, description du site) ; bouton « Traduire en anglais » DeepL dans tous les formulaires dashboard, le formulaire de témoignage public et les paramètres |
| Emails automatiques localisés | Confirmations/réponses visiteurs dans la langue du formulaire (templates FR/EN, dates localisées) ; notifications équipe en français ; coordonnées des templates (téléphone, email, adresse) lues en base (Paramètres) |
| Divers | Conversion de devises temps réel (Frankfurter), carte Google Maps intégrée, boutons WhatsApp, SEO/robots/sitemap |

Documentation associée livrée dans le dépôt : `docs/guide-dashboard.md` (manuel utilisateur v2.1), `docs/audit-complet.md` (audit + corrections appliquées), `docs/deployment-lws.md`, `docs/api.md`.

## 3. Inventaire des intégrations tierces utilisées

Chaque ligne correspond à un appel réel dans le code (vérifié par recherche dans le dépôt). « Déclencheur de coût » = le mécanisme qui, lorsque le trafic augmente, fait basculer du gratuit/inclus vers du payant.

| Service | Rôle dans le produit | Points d’usage (code) | Plan présumé actuel | Limites gratuites / incluses | Déclencheur de coût avec le trafic |
|---|---|---|---|---|---|
| **LWS Perso** (hébergement mutualisé) | Héberge l’API PHP (`api.`) ; FTP de déploiement ; certificats SSL AutoSSL ; messagerie du domaine (`contact@…` via MX LWS) | `.github/workflows/deploy-lws.yml`, `php-api/` | **1 an prépayé par le client** | Trafic et ressources de la formule mutualisée (CPU/IO plafonnés par l’hébergeur selon formule) ; sauvegardes journalières LWS incluses | **Renouvellement annuel** de la formule ; dépassement des ressources mutualisées (CPU) si l’API devient très sollicitée → formule supérieure ou VPS |
| **Vercel** | Héberge le frontend (site + dashboard) et le proxy `/api/*` | `next.config.ts` (rewrites), `deploy-frontend.yml` | **Hobby (gratuit)** | 100 Go de transfert/mo, 1 M de requêtes CDN/mo, 1 M d’invocations de fonctions/mo, 5 000 transformations d’images/mo | **Pro à 20 $/mo** dès dépassement des quotas Hobby (bande passante surtout : pages + images locales de `public/`) ; au-delà : 1 To inclus puis ~0,15 $/Go |
| **Aiven PostgreSQL** | Base de données (fallback actuel : contenus, utilisateurs, réservations, demandes, paramètres) | `php-api/lib/Db.php` (pilote selon schéma de l’URL) | **À vérifier en console** (Free/Developer/Hobbyist) | Free : 0 $ (1 CPU, 1 Go RAM, 1 Go stockage, sans pooling) · Developer : 5 $/mo (8 Go) · Hobbyist : dès 12 $/mo (8 Go) | Passage au palier supérieur quand stockage/connexions augmentent ; **les plans Free/Developer n’incluent pas le connection pooling** (à prévoir sous trafic) ; Aiven peut arrêter un service gratuit inutilisé — risque d’extinction à surveiller |
| **Resend** | Emails transactionnels (confirmations, notifications, statuts, réponses, réinitialisations) — templates localisés FR/EN alimentés par les paramètres en base | `php-api/lib/External.php` (`api.resend.com/emails`), `MailTemplates.php` | **Free** (clé API présente) | **3 000 emails/mois et 100/jour max** (pas de dépassement possible en Free : l’envoi s’arrête au quota) | **Pro 20 $/mo pour 50 000 emails/mo** (puis 35 $/mo/100k, dépassement 0,90 $/1 000) dès que le volume moyen dépasse ~100 envois/jour |
| **DeepL API** | Traductions : boutons dashboard, auto-traduction des témoignages, bouton du formulaire public, réponse EN optionnelle | `External::translateTexts` (`api(-free).deepl.com`), `TranslateApi`, `PublicApi::translatePublic` | **Free API** (clé présente, suffixe `:fx`) | Quota mensuel de caractères du plan gratuit (historiquement 500 000 caractères/mois — **compteur à vérifier dans la console DeepL**) ; endpoint public déjà rate-limité (10 appels/15 min/IP) | Plan API payant au-delà du quota gratuit (base mensuelle + prix par million de caractères supplémentaires — tarif à confirmer en console DeepL) |
| **imgBB** | Hébergement distant des images uploadées via la médiathèque (URL publiques) | `External::uploadToImgBB`, `MediaApi.php` | **Gratuit** (clé API) | Uploads gratuits (32 Mo/image max) ; **pas d’API de suppression** (suppression manuelle via `delete_url` conservée en base) | Aucun coût direct ; en alternative, bascule possible sur le **stockage local LWS** (déjà implémenté : quota disque de la formule LWS) |
| **Frankfurter** | Taux de change EUR/USD temps réel (affichage des prix convertis) | `PublicApi::exchangeRates` (`api.frankfurter.app`), sans clé | **Gratuit** | Usage raisonnable (données BCE, mises à jour quotidiennes) ; 1 appel par session visiteur concernée | Aucun (service gratuit sans clé) ; risque : indisponibilité → repli sur le taux par défaut côté client |
| **Google Maps Embed** | Carte intégrée sur la page contact | `lib/constants.ts` (`embedUrl` iframe) | **Gratuit** (embed sans clé) | Intégration iframe classique sans facturation | Aucun en l’état (une version « Maps JavaScript API » avec clé serait facturable à l’usage — non utilisée) |
| **Google Fonts** | Polices du site (Playfair Display, Inter) | `app/layout.tsx` (`next/font/google`) | **Gratuit** | Polices auto-hébergées au build par Next.js | Aucun |
| **WhatsApp (`wa.me`)** | Boutons d’appel WhatsApp | `lib/constants.ts`, footer/contact | **Gratuit** | Liens profonds sans API | Aucun |
| **GitHub** | Dépôt + CI/CD (Actions) + déploiement Vercel natif | `.github/workflows/*` | **Public (gratuit)** | Minutes Linux standard offertes sur les dépôts publics | Si le dépôt devenait privé : 2 000 min/mo incluses (Hobby), puis ~0,008 $/min |
| **Nom de domaine** `.com` | `wondertoursandservices.com` (+ sous-domaine `api.`) | DNS chez le registrar/LWS | **Renouvellement annuel** | Souvent offert la 1ʳᵉ année avec un hébergement LWS | Renouvellement annuel (~9 € HT/an en tarif public LWS pour un `.com` — montant exact selon facture/registrar) |

**Explicitement absents du code** (donc sans coût, mais à prévoir si le besoin naît) : aucun outil d’analytics (Google Analytics/Plausible/Matomo), aucun anti-bot type CAPTCHA (protection actuelle : honeypot + rate-limiting), aucun monitoring d’erreurs (Sentry), aucun service de paiement en ligne (les réservations sont des demandes, sans règlement intégré).

## 4. Coûts à la charge du client

### 4.1 Coûts fixes déjà engagés ou récurrents

| Poste | Montant / échéance | Statut |
|---|---|---|
| **Hébergement LWS Perso (1 an)** | Selon facture LWS du client (formule Perso : tarifs publics de départ ~1,49–3,99 € HT/mois selon promotion/formule — **reporter le montant exact et la date de renouvellement depuis la facture**) | **Déjà payé pour 1 an** ; renouvellement annuel à la même formule |
| **Nom de domaine `.com`** | ~9 € HT/an en tarif public (souvent inclus/offert la 1ʳᵉ année avec LWS) | Renouvellement annuel chez le registrar |
| **Aiven PostgreSQL** | 0 $ si plan Free/Developer confirmé, sinon dès 5–12 $/mo | **À confirmer dans la console Aiven** (plan de l’instance `pg-wondert…`) |
| **GitHub / Vercel / Resend / DeepL / imgBB** | 0 $ en régime actuel (plans gratuits ci-dessus) | Rien à payer tant que les seuils du §5 ne sont pas franchis |

### 4.2 Volumes d’emails générés par l’activité (Resend)

Comptage réel d’après le code, par événement métier :

| Événement | Emails envoyés |
|---|---|
| Réservation créée sur le site | 2 (confirmation client + notification équipe) |
| Changement de statut d’une réservation (dashboard) | 1 (client) |
| Demande de contact créée | 2 (accusé visiteur + notification équipe) |
| Réponse à une demande depuis le dashboard | 1 (visiteur) |
| Témoignage soumis | 1 (notification équipe) |
| Création de compte / réinitialisation de mot de passe | 1 à 2 (occasionnel) |

### 4.3 Scénarios de croissance chiffrés

Hypothèses d’activité quotidienne (à adapter à vos chiffres réels) :

| Scénario | Activité / jour | Emails / mois ≈ | DeepL ≈ | Conséquences tarifaires |
|---|---|---|---|---|
| **Modéré** (350 visites/jour) | 5 réservations, 10 demandes de contact, 3 témoignages, ~10 statuts/réponses | ~1 300 | < 100 000 caractères | **Tout reste gratuit** : Resend Free (< 3 000/mo et < 100/jour), DeepL Free, Vercel Hobby (bande passante très inférieure à 100 Go) |
| **Fort** (×3) | 15 réservations, 30 demandes, 9 témoignages | ~4 000 | ~200 000–300 000 caractères | **Resend Pro : 20 $/mo** (le Free bloque à 3 000/mo et 100/jour) ; DeepL et Vercel encore dans les quotas gratuits |
| **Très fort** (×10) | 50 réservations, 100 demandes, 30 témoignages | ~13 000 | ~500 000–800 000 caractères | Resend Pro 20 $/mo (inclus 50 000) · DeepL plan API payant au-delà du gratuit (~base mensuelle + ~25 $/million de caractères, à confirmer en console) · Vercel Pro 20 $/mo probables si la bande passante dépasse 100 Go/mo |
| **À très fort trafic** | — | > 50 000 | > 2 M de caractères | Resend Pro 35 $/mo (100 000) puis dépassement 0,90 $/1 000 ; Vercel Pro + dépassements bande passante (0,15 $/Go au-delà du To inclus) ; Aiven Hobbyist/Startup selon charge |

À titre de repère stable : même à trafic ×10, le surcoût récurrent resterait de l’ordre de **20 à 50 $/mois** (Resend + éventuels Vercel/Aiven), DeepL ne devenant payant qu’au-delà d’environ 2 000 traductions de témoignages/mois ou d’un usage dashboard très intensif.

## 5. Seuils de vigilance (à surveiller dans les consoles)

| Service | Seuil à surveiller | Où le voir | Action au franchissement |
|---|---|---|---|
| Resend | 3 000 emails/mo · 100/jour (Free) ; **statut de vérification du domaine** | **Dashboard → Console** (domaine + estimation interne du mois) ; console Resend → Usage / Domains (volume exact) | Passer Pro (20 $/mo) ; finaliser la vérification DKIM/SPF du domaine |
| DeepL | Compteur de caractères du plan gratuit | **Dashboard → Console** (jauge en %) ; console DeepL → Usage | Plan API payant si dépassement récurrent |
| Vercel | 100 Go/mo de bande passante · 1 M de requêtes CDN | Console Vercel → Usage | Pro (20 $/mo) |
| Aiven | Stockage (1 Go Free / 8 Go Developer), connexions, plan de l’instance | Console Aiven → facturation du service | Developer (5 $) puis Hobbyist (≥12 $) — prévoir le pooling dès que le trafic croît |
| LWS | Date de renouvellement annuel ; quotas disque/CPU de la formule Perso | Espace client LWS | Renouvellement ou formule supérieure |
| Domaine | Date de renouvellement `.com` | **Dashboard → Console** (RDAP, alerte J-90/J-30 ; expiration constatée : 15/10/2027) ; registrar | Renouvellement annuel |
| imgBB | Volume d’images hébergées | **Dashboard → Console** (comptage interne médiathèque) ; compte imgBB | Bascule possible sur le stockage local LWS (déjà implémenté) |

## 6. Risques et points d’attention au jour de la livraison

1. **Livraison des emails** : le smoke de production montre que Resend refuse encore les envois de réponse (réponse 502) malgré la présence des enregistrements DKIM/SPF — le **statut « Verified » du domaine dans la console Resend** (et la validité de la clé API) reste à confirmer côté client. Tant que ce n’est pas résolu, les emails automatiques peuvent échouer silencieusement (comportement « best effort » du code : l’activité continue, l’envoi est journalisé côté serveur). Le dashboard affiche une alerte si la clé Resend est absente, et la **console de supervision indique désormais le statut exact du domaine** (API Resend `GET /domains`) pour trancher ce point sans accès à la console fournisseur.
2. **Base Aiven** : vérifier le plan exact de l’instance. Un plan gratuit peut être arrêté par Aiven en cas d’inactivité prolongée et n’offre pas de pooling de connexions.
3. **Hébergement mutualisé LWS** : performances partagées ; surveiller temps de réponse de l’API en cas de pic (les pages publiques appellent l’API à chaque affichage).
4. **Sauvegardes** : LWS annonce des sauvegardes journalières de l’hébergement ; la base Aiven bénéficie des backups du plan choisi (rétention selon plan). **Tester une restauration** au moins une fois.
5. **Pas de mesure d’audience** : aucun outil d’analytics n’est installé — l’évolution du trafic se lit dans les consoles Vercel/LWS/Aiven, pas dans le site.

## 7. Checklist de passation

- [ ] Accès consoles transférés et mots de passe changés : **LWS** (hébergement + domaine), **Vercel**, **Aiven**, **Resend** (vérifier le domaine + la clé), **DeepL**, **imgBB**, **GitHub** (propriété du dépôt `codertobi77/wondertours`).
- [ ] Secrets GitHub Actions à jour (`DATABASE_URL`, `AUTH_SECRET`, `RESEND_API_KEY`, `DEEPL_API_KEY`, `IMGBB_API_KEY`, `MAIL_FROM`, accès FTP LWS) — procédure : `docs/deployment-lws.md`.
- [ ] Dates de renouvellement inscrites à l’agenda : hébergement LWS (annuel, à saisir aussi dans **Dashboard → Console** pour l’alerte d’échéance), nom de domaine (annuel, suivi automatique RDAP dans la Console).
- [ ] Tokens optionnels posés si souhaité pour la Console en direct : `VERCEL_TOKEN`, `AIVEN_TOKEN`/`AIVEN_PROJECT`/`AIVEN_SERVICE` (secrets GitHub Actions).
- [ ] Documentation remise à l’équipe : `docs/guide-dashboard.md` (utilisation quotidienne), `docs/audit-complet.md` (historique qualité/sécurité), `docs/api.md`.
- [ ] Premier point de contrôle à J+30 : compteurs Resend/DeepL/Vercel/Aiven vs seuils du §5.

---

*Rapport établi à partir du code livré (`master`, état au 16 décembre 2026) et des tarifs publics des fournisseurs relevés le 10 décembre 2026. Les montants d’abonnements déjà souscrits (LWS 1 an, domaine, plan Aiven éventuel) sont ceux des factures du client et priment sur les tarifs publics indicatifs.*

# Guide d'utilisation du tableau de bord — Wonder Tours and Services

> Manuel destiné à l'équipe de **Wonder Tours and Services** : administrateurs et éditeurs du back-office du site [wondertoursandservices.com](https://wondertoursandservices.com).
> Version 2.1 — 16 décembre 2026. Ce guide décrit l'interface et les comportements réellement en vigueur (vérifiés dans le code de l'application) ; en cas de divergence avec une ancienne version, c'est celui-ci qui fait foi.

---

## Sommaire

1. [Accéder au tableau de bord](#1-accéder-au-tableau-de-bord)
2. [Comprendre l'interface](#2-comprendre-linterface)
3. [Administrateur, éditeur, lecteur : qui peut faire quoi](#3-administrateur-éditeur-lecteur--qui-peut-faire-quoi)
4. [L'écran d'accueil : vue d'ensemble](#4-lécran-daccueil--vue-densemble)
5. [Gérer les circuits](#5-gérer-les-circuits)
6. [Gérer les destinations](#6-gérer-les-destinations)
7. [Gérer les catégories de circuits](#7-gérer-les-catégories-de-circuits)
8. [Gérer les services](#8-gérer-les-services)
9. [Gérer le blog](#9-gérer-le-blog)
10. [Modérer les témoignages](#10-modérer-les-témoignages)
11. [Suivre les réservations](#11-suivre-les-réservations)
12. [Traiter les demandes de contact](#12-traiter-les-demandes-de-contact)
13. [Utiliser la médiathèque](#13-utiliser-la-médiathèque)
14. [Gérer les comptes utilisateurs (administrateurs uniquement)](#14-gérer-les-comptes-utilisateurs-administrateurs-uniquement)
15. [Configurer les paramètres du site](#15-configurer-les-paramètres-du-site)
16. [Traduction automatique en anglais (DeepL)](#16-traduction-automatique-en-anglais-deepl)
17. [Emails automatiques](#17-emails-automatiques)
18. [Visibilité sur le site public : quand un changement apparaît-il ?](#18-visibilité-sur-le-site-public--quand-un-changement-apparaît-il-)
19. [Bonnes pratiques](#19-bonnes-pratiques)
20. [Dépannage](#20-dépannage)
21. [Checklists](#21-checklists)

---

## 1. Accéder au tableau de bord

### Se connecter

1. Ouvrez **https://wondertoursandservices.com/dashboard** dans votre navigateur.
2. Saisissez votre **email** et votre **mot de passe**, puis cliquez sur **« Se connecter »**.
3. L'icône en forme d'œil à droite du champ mot de passe permet d'afficher ou de masquer ce que vous tapez.

Votre session reste active pendant **7 jours** sur le même navigateur, sans avoir à vous reconnecter à chaque visite.

> 💡 Mettez la page en favori : `wondertoursandservices.com/dashboard`.
> 💡 Après trop de tentatives de connexion échouées depuis une même adresse IP (10 en 15 minutes), le site peut afficher « Trop de tentatives. Réessayez plus tard. » : patientez quelques minutes avant de réessayer.

### Mot de passe oublié

1. Sur la page de connexion, cliquez sur **« Mot de passe oublié ? »**.
2. Saisissez l'email de votre compte et cliquez sur **« Envoyer le lien »**.
3. Si un compte **actif** existe avec cet email, vous recevez un lien de réinitialisation. **Il expire au bout d'une heure (60 minutes) et ne peut être utilisé qu'une seule fois.**
4. Suivez le lien (copiez l'URL complète depuis l'email, jeton inclus), saisissez un **nouveau mot de passe (12 caractères minimum)**, confirmez-le, puis cliquez sur **« Modifier le mot de passe »**.

> 💡 Le message affiché à l'écran est volontairement identique que l'email existe ou non (« Si un compte actif existe… ») : c'est une protection contre l'énumération des comptes. Si rien n'arrive, vérifiez l'orthographe de l'email et vos **spams**.
> 💡 Après une réinitialisation réussie, un email de confirmation vous est envoyé.

### Se déconnecter

En haut à droite, cliquez sur l'icône de déconnexion (ou ouvrez le menu de votre avatar sur mobile, puis **« Déconnexion »**). À faire systématiquement sur un ordinateur partagé.

---

## 2. Comprendre l'interface

Le menu latéral (bouton ☰ en haut à gauche sur mobile) donne accès à :

| Menu | Contenu |
|------|---------|
| Tableau de bord | Vue d'ensemble et statistiques |
| Circuits | Catalogue des circuits touristiques |
| Destinations | Pays et régions proposés |
| Catégories | Catégories des circuits |
| Témoignages | Avis des voyageurs |
| Blog | Articles du blog |
| Catégories blog | Catégories des articles |
| Services | Services présentés sur le site |
| Réservations | Réservations reçues du site |
| Contact | Demandes de devis et de contact reçues |
| Médiathèque | Images du site |
| Utilisateurs | Comptes de l'équipe (**administrateurs uniquement**, voir §3) |
| Console | Supervision des services et de leurs seuils (**admin uniquement**) |
| Paramètres | Coordonnées et informations du site |

En bas du menu, **« ← Retour au site »** ouvre la partie publique.

**Conventions communes à toutes les listes :**

- Le compteur sous le titre indique le nombre total d'éléments en base.
- Le champ **« Rechercher… »** de chaque liste filtre la liste complète (toutes les pages sont chargées automatiquement). Les listes **Catégories** et **Catégories blog** n'ont pas de champ de recherche.
- Les actions par ligne utilisent les mêmes icônes partout : **👁 / 👁‍🗨 Activer-Désactiver** (ou Publier-Dépublier pour le blog), **✏️ Modifier**, **🗑 Supprimer** (avec demande de confirmation). Le libellé exact s'affiche en survolant l'icône.
- En cas d'erreur sur une action, un petit **⚠ rouge** s'affiche à côté de l'icône fautive : survolez-le pour lire le message (souvent un refus lié à votre rôle, voir §3).
- Les boutons de création (« Nouveau circuit », « Nouvel article »…) ouvrent un **formulaire** ; le bouton **« Enregistrer »** valide et ramène à la liste. Tous les champs marqués **\*** sont obligatoires et contrôlés avant l'envoi.


---

## 3. Administrateur, éditeur, lecteur : qui peut faire quoi

Chaque compte a un rôle, affiché dans le menu utilisateur en haut à droite : **Administrateur**, **Éditeur** ou **Lecteur**.

**Menu « Console » (administrateurs uniquement)** : supervision des services tiers — jauge DeepL (caractères consommés/limite), statut de vérification du domaine Resend et estimation du volume d’e-mails du mois, expiration du nom de domaine (source RDAP), volumes de la médiathèque (imgBB/local), espace disque serveur et date de renouvellement LWS (modifiable sur la page), état Vercel/Aiven quand un token est configuré. Données rafraîchies au plus toutes les 10 minutes ; chaque carte renvoie vers la console du fournisseur pour le détail.

| Action | Administrateur | Éditeur | Lecteur |
|--------|:---:|:---:|:---:|
| Voir les listes, statistiques et paramètres | ✅ | ✅ | ✅ |
| Créer / modifier / activer-désactiver un circuit, une destination, une catégorie, un service, un article, une catégorie de blog | ✅ | ✅ | ❌ |
| **Supprimer** un circuit, une destination, une catégorie, un service, un article, une catégorie de blog | ✅ | ✅ | ❌ |
| Modifier / masquer / supprimer un témoignage | ✅ | ✅ | ❌ |
| Changer le statut d'une réservation ou d'une demande de contact | ✅ | ✅ | ❌ |
| **Supprimer** une réservation ou une demande de contact | ✅ | ❌ | ❌ |
| Uploader, retoucher les textes alternatifs ou supprimer un média | ✅ | ✅ | ❌ |
| Traduire en anglais (DeepL) | ✅ | ✅ | ❌ |
| Modifier les paramètres du site | ✅ | ✅ | ❌ |
| **Menu « Utilisateurs »** (créer, modifier, désactiver, supprimer des comptes) | ✅ | ❌ | ❌ |

**À retenir :**

- **La seule différence entre administrateur et éditeur** : la gestion des comptes utilisateurs et la suppression des réservations / demandes de contact. Tout le reste est identique.
- **Le menu « Utilisateurs » n'apparaît que pour les administrateurs.** Pour un éditeur ou un lecteur qui taperait malgré tout l'adresse `/dashboard/users`, l'écran le renvoie automatiquement à l'accueil.
- **L'interface affiche les boutons à tous les rôles** (y compris au lecteur) : c'est le serveur qui refuse réellement l'action. Concrètement, un lecteur qui clique sur « Enregistrer » ou sur 🗑 verra un refus (⚠ + message). De même, un éditeur voit l'icône 🗑 sur les réservations et demandes de contact, mais la suppression lui est refusée : seul un administrateur peut supprimer ces lignes.
- Un compte **désactivé** (case « Actif » décochée par un administrateur) ne peut plus se connecter ; une session déjà ouverte cesse de fonctionner dès la vérification suivante.

---

## 4. L'écran d'accueil : vue d'ensemble

La page d'accueil (« Tableau de bord ») affiche, pour tous les rôles connectés :

**Quatre indicateurs :**

| Indicateur | Signification |
|------------|---------------|
| **Circuits actifs** | Circuits visibles sur le site, avec le total et le nombre « à la une » |
| **Réservations ce mois** | Réservations reçues depuis le 1ᵉʳ du mois, avec les compteurs « en attente » et « confirmées » (toutes dates confondues) |
| **Demandes de contact** | Total des demandes reçues, avec les « nouvelles » et celles « en cours » |
| **Revenus ce mois** | Somme (FCFA) des prix des réservations du mois |

**Deux listes d'activité récente** : les 5 dernières **réservations** et les 5 dernières **demandes de contact**, avec leur statut (les boutons « Voir toutes les réservations » / « Voir toutes les demandes » ouvrent les listes complètes).

**Actions rapides** : « + Nouveau circuit », « + Nouvel article », « + Nouvelle destination », « Paramètres ».

---

## 5. Gérer les circuits

Le menu **Circuits** ouvre le catalogue affiché dans la partie publique du site.

### La liste des circuits

- Le champ **« Rechercher un circuit… »** filtre la liste chargée sur le titre et la description.
- Colonnes : **Circuit** (titre + badge ambre **« À la une »** si le circuit est mis en avant), **Destination**, **Catégorie(s)**, **Durée** (« Sur mesure » si aucune durée n'est renseignée), **Prix**, **Statut** (« actif » / « inactif »).
- **Actions par ligne** : 👁 **Activer/Désactiver** (visible/invisible sur le site, sans supprimer), ✏️ **Modifier**, 🗑 **Supprimer** (confirmation demandée).

> ⚠️ La suppression est définitive et sans corbeille. Pour retirer temporairement un circuit du site, préférez **Désactiver**.

### Créer ou modifier un circuit

Cliquez sur **« Nouveau circuit »** (ou ✏️ sur une ligne), remplissez le formulaire, puis **« Enregistrer »**. L'ordre conseillé : créez d'abord les **destinations** et **catégories** (§6-§7), elles apparaissent ensuite dans les listes déroulantes du formulaire.

**Informations de base** (`*` = obligatoire) :

- **Titre (FR) \*** — titre affiché en français ; **Prix \*** — voir « Détails » ci-dessous. Ce sont les deux seuls champs bloquants du formulaire.
- Titre (EN), Sous-titre (FR / EN), Description (FR / EN).

**Itinéraire :**

- **Durée (jours)** et **Durée (nuits)** — laissez vide pour un circuit sur mesure.
- **Programme détaillé FR** — **une ligne par jour**, au format `Titre : description` :
  ```
  Jour 1 : Arrivée à Cotonou et transfert à Ouidah
  Jour 2 : Visite de la Porte du Non-Retour et des temples vodoun
  ```
  Même format pour la version EN.

**Points forts**, **Services inclus**, **Services non inclus** : **un élément par ligne**, en FR et en EN.

**Détails :**

- **Destination** — liste déroulante (le choix est recommandé : c'est lui qui rattache le circuit à un pays sur le site).
- **Prix \*** (FCFA par défaut) — **Devise** : XOF (FCFA), EUR ou USD.
- **Difficulté** — Facile / Modéré / Difficile (défaut : Modéré).
- **Min. / Max. participants**.
- **URL de l'image principale** — copiez l'URL d'une image de la médiathèque (§13).

**Catégories** : cochez toutes celles qui s'appliquent (plusieurs possibles).

**Statut :**

- **Actif** (coché par défaut) — circuit visible sur le site.
- **À la une** — circuit mis en avant (page d'accueil, en tête des listes).

### Traduction automatique

Le bouton **« Traduire en anglais (DeepL) »** couvre **tous les champs français du formulaire** (titre, sous-titre, description, points forts, programme, inclus / non inclus), envoyés par lots de 20 textes. Voir §16 pour la marche à suivre et les cas d'échec.

> ⚠️ **Attention aux URL publiques** : l'adresse d'un circuit sur le site (`/circuits/<slug>`) est déduite de son titre. Si vous modifiez le titre d'un circuit existant, son URL publique change : les anciens liens (partages, favoris, moteurs de recherche) ne mèneront plus à la page. Même règle pour les destinations, catégories et articles du blog (§9).

---

## 6. Gérer les destinations

Les destinations (Bénin, Togo, Ghana…) structurent le catalogue. Le menu **Destinations** présente chaque destination en carte : nom, région/pays, badge « active » / « inactive », avec les actions **Activer/Désactiver**, **Modifier**, **Supprimer**. Le champ de recherche filtre sur le nom et le pays.

**Formulaire** : **Nom (FR) \*** (2 caractères minimum), Nom (EN), Description (FR / EN) + bouton Traduire, **Pays**, **Région**, **URL de l'image**, case **« Actif »** (cochée par défaut).

> 💡 Renommer une destination régénère son adresse publique ; voir la remarque « URL publiques » au §5.

---

## 7. Gérer les catégories de circuits

Les catégories (Histoire, Nature, Littoral, Aventure…) apparaissent comme filtres sur le site public. Le menu **Catégories** présente les catégories en cartes (couleur, badge active/inactive) avec les mêmes actions **Activer/Désactiver**, **Modifier**, **Supprimer**. Cette liste n'a pas de champ de recherche.

**Formulaire** :

- **Nom (FR) \*** (2 caractères minimum), Nom (EN), Description (FR / EN) + bouton Traduire.
- **Icône** — Monument, Histoire, Nature, Littoral, Vodoun, Expérience locale, Aventure, Photographie, Gastronomie ou Musique.
- **Couleur** — sélecteur de couleur (+ code hexadécimal) identifiant visuellement la catégorie.
- **Ordre d'affichage** — plus le nombre est petit, plus la catégorie apparaît tôt dans les listes.
- Case **« Actif »**.

---

## 8. Gérer les services

Les services (circuits, transport, hébergement, guide…) sont présentés sur la page d'accueil du site. Le menu **Services** présente les services en cartes (titre, lien de destination, badge active/inactive) avec **Activer/Désactiver**, **Modifier**, **Supprimer**. La recherche filtre sur le titre et la description.

**Formulaire** :

- **Titre (FR) \*** (2 caractères minimum), Titre (EN), Description (FR / EN) + bouton Traduire.
- **Lien (URL)** — la page vers laquelle le service pointe (ex. `/circuits`).
- **Icône** — Carte, Calendrier, Hôtel, Guide, Transport, Vol, Restauration, Photographie, Divertissement, Bien-être ou Premium.
- **Ordre d'affichage** et case **« Actif »**.

---

## 9. Gérer le blog

### La liste des articles

Colonnes : **Article** (titre + badge « À la une »), **Catégorie**, **Publié le**, **Vues**, **Statut**, **Actions**. Le statut est **« publié »** ou **« brouillon »** : seul un article **publié** est visible sur le site. La recherche filtre sur le titre et l'extrait.

**Actions** : **Publier / Dépublier** (affiche ou retire l'article du site, sans le supprimer), **Modifier**, **Supprimer** (avec confirmation).

> ℹ️ La date « Publié le » est fixée **à la première publication uniquement** : dépublier puis republier un article ne change pas sa date d'origine.

### Rédiger un article

Cliquez sur **« Nouvel article »**. Le formulaire propose **deux boutons d'enregistrement** :

- **« Brouillon »** — enregistre sans publier : vous pourrez le reprendre plus tard ;
- **« Publier »** — enregistre et rend l'article immédiatement visible sur le site.

Champs :

- **Informations de base** : **Titre (FR) \*** (3 caractères minimum), Titre (EN), Extrait (FR / EN) — petit texte d'accroche affiché dans les listes.
- **Contenu** : **Contenu (FR) \*** (10 caractères minimum) ; Contenu (EN) + bouton Traduire. Le contenu est du **texte brut** : pas de mise en forme riche (gras, titres, liens) dans ce formulaire — écrivez des paragraphes simples.
- **Détails** : **Catégorie** (liste déroulante), **URL de l'image de couverture** (depuis la médiathèque, §13), **Tags** séparés par des virgules (ex. `histoire, abomey, culture`), **Temps de lecture (minutes)**.
- **Statut** : case **« À la une »** pour mettre l'article en avant.

> ⚠️ Comme pour les circuits, l'adresse publique d'un article (`/blog/<slug>`) est déduite de son titre : modifier le titre d'un article publié change son URL.

### Catégories de blog

Menu **Catégories blog** : cartes avec couleur, slug, badge active/inactive et actions **Activer/Désactiver**, **Modifier**, **Supprimer** (pas de champ de recherche sur cette liste).

**Formulaire** : **Nom (FR) \*** (2 caractères minimum), Nom (EN), Description (FR / EN) + bouton Traduire, **Couleur**, **Ordre d'affichage**, case **« Actif »**.

---

## 10. Modérer les témoignages

Les témoignages sont les avis des voyageurs, affichés sur le site public. Deux sources :

- **Les visiteurs** laissent un avis depuis la page Témoignages du site (« Partager mon témoignage »). L'avis est **publié immédiatement** (visible dès la soumission sur le site — page Témoignages et accueil — avec la **date du jour ajoutée automatiquement**, mais **pas encore « vérifié »**) et **l'équipe reçoit un email de notification**. Le texte est traduit automatiquement (DeepL) dans l'autre langue quand le service est disponible — un échec de traduction n'empêche jamais la publication. Dans le formulaire public, le visiteur saisit un seul champ (dans la langue de l'interface affichée) et peut prévisualiser la traduction dans l'autre langue via le bouton **« Traduire »** avant l'envoi ; la liste publique se met à jour immédiatement après la soumission, sans rechargement.
- **Le dashboard ne propose pas de bouton « Nouveau témoignage »** dans la liste : son rôle est la **modération** des avis reçus.

### La liste et les badges

Chaque carte affiche : note en étoiles, badges **« À la une »**, **« visible » / « masqué »**, **« vérifié »**, nom, pays, date du voyage et texte. Recherche sur le nom et le texte. Actions par ligne : ✏️ **Modifier**, 🗑 **Supprimer** (avec confirmation). Il n'y a **pas de bouton de masquage rapide** dans la liste : pour masquer un avis, ouvrez-le (✏️), décochez **« Actif »**, enregistrez.

### Le formulaire de modération

- **Informations client** : **Nom complet \*** (2 caractères minimum), **Pays**, **« Circuit / Service concerné »** (liste déroulante des circuits).
- **Contenu** : **Note \*** — cliquez sur les étoiles (1 à 5) ; **Témoignage (FR) \*** (10 caractères minimum) ; Témoignage (EN) + bouton Traduire ; **Date du voyage**.
- **Photo du client** : URL de la photo (depuis la médiathèque).
- **Statut** :
  - **Vérifié** — avis relu et confirmé par l'équipe (badge « vérifié » sur le site) ;
  - **À la une** — avis mis en avant sur la page d'accueil ;
  - **Actif** — avis visible sur le site. Décoché = masqué.

> 💡 Routine recommandée : à chaque nouvel avis (vous êtes notifié par email), relisez-le ici, cochez **« Vérifié »** s'il est authentique, corrigez la traduction anglaise si besoin ; supprimez ou masquez tout contenu inapproprié.

---

## 11. Suivre les réservations

Quand un visiteur réserve sur le site public, la réservation apparaît ici avec une **référence unique `WT-XXXXXX`** (ex. `WT-482913`), utilisée dans tous les emails du client : citez-la dans vos échanges. Le prix total affiché est calculé automatiquement à la réservation (prix du circuit × participants, en FCFA).

> ⚠️ Il n'est pas possible de créer une réservation manuellement dans le dashboard : elles viennent uniquement du site public.

### La liste

Colonnes : **Référence, Client** (nom + email), **Circuit**, **Date** (date de voyage), **Participants**, **Prix**, **Statut**, **Actions**. La recherche accepte le nom du client, son email ou la référence. Le bouton **« Détail »** affiche le téléphone, le type, la date de retour, la devise et les notes du client.

### Les statuts

| Statut | Signification |
|--------|---------------|
| **En attente** (jaune) | Statut initial à la réception |
| **Confirmée** (vert) | Réservation validée avec le client |
| **Annulée** (rouge) | La réservation n'aura pas lieu |
| **Terminée** (bleu) | Le voyage a eu lieu |

### Changer le statut

Trois boutons par ligne : ✓ **« Confirmer »**, ✗ **« Annuler »**, 📦 **« Marquer terminé »**. Il n'y a pas de bouton pour repasser une réservation en « En attente » depuis l'interface.

> 📧 **Important** : à chaque changement **réel** de statut, un email est envoyé automatiquement au client (« Votre réservation WT-XXXXXX est confirmée / annulée / terminée »). Cliquez sur le bon bouton du premier coup — re-cliquer sur le statut déjà en vigueur ne renvoie pas d'email. L'envoi est « best effort » : si le service d'email est indisponible, le statut change quand même et aucun message ne part (voir §17).

> 🔒 La **suppression** d'une réservation (🗑) est **réservée aux administrateurs** : un éditeur la verra mais elle sera refusée. Pour un éditeur, « Annuler » le statut est le geste normal ; la suppression définitive relève de l'administrateur.

---

## 12. Traiter les demandes de contact

Chaque formulaire de devis / contact rempli sur le site arrive ici, avec un **accusé de réception automatique** au visiteur lui promettant une réponse sous 24 à 48 h.

### La liste

Colonnes : **Contact** (nom + email), **Sujet**, **Type**, **Reçue le**, **Statut**, **Actions**. Le **Type** indique l'objet : `circuit`, `stay` (séjour), `hotel` (hôtel), `info` (information), `other` (autre). La recherche accepte le nom, l'email ou le sujet.

> ℹ️ Cliquez sur **« Détail »** sur une ligne pour afficher le **message complet, le téléphone, la date de voyage et le nombre de voyageurs** sans quitter la liste.

### Les statuts et leur traitement

| Statut | Signification |
|--------|---------------|
| **Nouvelle** (bleu) | Reçue, pas encore traitée |
| **En cours** (jaune) | Prise en charge |
| **Répondue** (vert) | Vous avez répondu au visiteur |
| **Clôturée** (gris) | Dossier terminé |

Boutons par ligne : 🕐 **« En cours »**, ✓ **« Répondre »** (passe en *Répondue*), 📦 **« Clôturer »**.

> 📧 Le changement de statut seul n'envoie **aucun email** au visiteur. Pour répondre, utilisez le formulaire **« Répondre par email »** dans le détail d'une demande : l'email part directement au visiteur depuis `contact@wondertoursandservices.com` et la demande passe en « Répondue ». Pensez au délai de 24-48 h promis par l'accusé de réception.

### Répondre depuis le dashboard

1. Cliquez sur **« Détail »** sur la demande : le message complet s'affiche, suivi du formulaire de réponse (objet pré-rempli « Re: … », modifiable).
2. Écrivez votre réponse (10 caractères minimum), puis **« Envoyer la réponse »**.
3. En cas de succès, la demande passe en « Répondue » ; la réponse rapide par email remplace l'usage d'une boîte mail externe. Si le service d'email n'est pas configuré ou si l'envoi échoue, un message d'erreur s'affiche et la demande garde son statut — répondez alors par votre messagerie habituelle à l'adresse du visiteur.
4. **Visiteur anglophone** : cochez « Traduire en anglais avant l'envoi (DeepL) » pour envoyer une version anglaise traduite automatiquement de votre réponse.

Les emails automatiques envoyés aux visiteurs (confirmation de demande et de réservation) suivent la langue utilisée dans le formulaire du site ; les notifications internes à l'équipe restent en français.
> 🔒 Comme pour les réservations, la **suppression** d'une demande (🗑) est **réservée aux administrateurs**.

---

## 13. Utiliser la médiathèque

La médiathèque centralise les **images du site** : c'est d'elle que vous copiez les URL à coller dans les formulaires (circuits, destinations, articles de blog, photos de témoignages).

### Uploader une image

1. Dans le bloc **« Ajouter un fichier »**, choisissez une image : **JPEG, PNG, WebP, GIF ou SVG — 5 Mo maximum**. Pour les images fixes (hors SVG/GIF), les dimensions sont plafonnées à **4000 px** par côté.
2. Renseignez le **texte alternatif FR** (et EN) : description de l'image pour l'accessibilité et le référencement (ex. « Plage d'Ouidah au coucher du soleil »). Fortement recommandé.
3. Cliquez sur **« Uploader »** → le message « Fichier ajouté à la médiathèque. » confirme l'envoi.

> 💡 Les images fixes sont **automatiquement compressées dans votre navigateur** avant l'envoi (redimensionnées à 1920 px maximum, ~1,5 Mo) : inutile de les optimiser à la main. SVG et GIF sont envoyés tels quels.

### Utiliser une image dans un formulaire

1. Ouvrez la **Médiathèque**, trouvez la miniature.
2. Cliquez sur le bouton **copier l'URL** (une coche verte confirme la copie).
3. Collez l'URL dans le champ « URL de l'image » du formulaire concerné, puis enregistrez.

### Gérer les fichiers existants

- **Rechercher** par nom de fichier ou texte alternatif (FR/EN) — sur la liste chargée.
- **« Modifier les textes alternatifs »** — corrige les descriptions FR/EN directement sur la carte.
- 🗑 **Supprimer** — retire le fichier de la médiathèque (avec confirmation).

> ⚠️ Avant de supprimer une image, vérifiez qu'elle n'est plus utilisée par un circuit, un article ou un témoignage : son URL cessera d'afficher l'image ailleurs. Note : pour les images hébergées à distance (imgBB), la suppression retire l'entrée de la médiathèque ; le fichier distant peut subsister chez l'hébergeur (le lien de suppression est conservé en base pour le retirer manuellement si besoin).

---

## 14. Gérer les comptes utilisateurs (administrateurs uniquement)

Le menu **Utilisateurs** est réservé aux **administrateurs** (§3). Il liste les comptes de l'équipe : **Nom, Email, Rôle, Statut** (actif/désactivé), **Créé le**, avec recherche sur l'email, le prénom ou le nom.

### Créer un compte

1. Cliquez sur **« Nouvel utilisateur »**.
2. Renseignez **Prénom \***, **Nom \***, **Email \***.
3. Choisissez le **Rôle \*** : **Administrateur**, **Éditeur** (défaut) ou **Lecteur**.
4. Saisissez un **mot de passe** (12 caractères minimum) et confirmez-le.
5. Laissez **« Actif »** coché, puis **« Créer »**.

Le nouvel utilisateur reçoit un **email de bienvenue** (« Votre compte Wonder Tours est prêt ») avec le lien du dashboard et la procédure en cas d'oubli. **Le mot de passe n'est jamais envoyé par email** : transmettez-le par un canal sûr (de vive voix, par exemple), ou invitez le collègue à utiliser « Mot de passe oublié ».

### Modifier ou désactiver un compte

- ✏️ **Modifier** — nom, email, rôle ; champ **« Nouveau mot de passe »** : laissez-le **vide pour conserver** le mot de passe actuel.
- **Désactiver** (décocher « Actif ») — la personne ne pourra plus se connecter, sans perdre son compte ni son historique.
- 🗑 **Supprimer** — suppression définitive du compte (confirmation demandée).

> ⚠️ Gardez le rôle **Administrateur** pour les seules personnes qui en ont réellement besoin. Rappel : l'éditeur peut tout le contenu, seules la gestion des comptes et la suppression des réservations/demandes lui échappent (§3).

---

## 15. Configurer les paramètres du site

Le menu **Paramètres** regroupe les informations affichées sur le site public (pied de page, page « À propos », coordonnées) :

| Groupe | Champs |
|--------|--------|
| **Informations du site** | Nom du site, Description (FR), Description — anglais |
| **Informations de contact** | Email, Téléphone, Adresse |
| **Réseaux sociaux** | Facebook, Instagram, YouTube, WhatsApp |
| **Biographie du fondateur** | Biographie — français, Biographie — anglais |
| **SEO** | URL du site |

Modifiez les champs, puis **« Enregistrer les modifications »** : la confirmation « Paramètres enregistrés. » s'affiche. Un champ laissé vide est enregistré vide (il n'efface pas l'ancienne valeur par magie : il la remplace).

> 💡 Renseignez de vrais comptes de réseaux sociaux (URL complètes, ex. `https://www.facebook.com/wondertours`) : ils apparaissent dans le pied de page du site.
> 💡 La **biographie du fondateur** (FR/EN) se reflète sur la page « À propos » dès l'enregistrement (après actualisation de la page publique, voir §18).
> 💡 Le **nom du site, l'URL, l'email, le téléphone et l'adresse** renseignés ici sont aussi ceux affichés dans le pied des **emails automatiques** (confirmations, réponses…) : pour changer le numéro affiché dans les emails, modifiez le champ **Téléphone** ici — aucun changement de code n'est nécessaire.


---

## 16. Traduction automatique en anglais (DeepL)

Chaque formulaire de contenu (circuit, destination, catégories, service, article, témoignage — ainsi que la description du site et la biographie dans les Paramètres) propose le bouton **« Traduire en anglais (DeepL) »** :

1. Rédigez d'abord **tous les champs français**.
2. Cliquez sur **« Traduire en anglais (DeepL) »** et patientez (« Traduction… »). Pour un circuit, tous les textes FR (y compris programme, points forts, inclus/non inclus) partent par lots de 20 ; si un lot échoue, **rien n'est appliqué** — recommencez ou saisissez à la main.
3. **Relisez les champs anglais générés**, corrigez si besoin, puis **« Enregistrer »**.

> ⚠️ La traduction requiert le service DeepL côté serveur. Sans configuration ou en cas de panne, un message d'erreur s'affiche sous le bouton : la saisie manuelle des champs EN reste toujours possible. Les champs EN ne sont pas obligatoires — mais la moitié de vos visiteurs potentiels parle anglais.

---

## 17. Emails automatiques

Tous les emails ci-dessous sont envoyés « au mieux » : si le service d'envoi est indisponible ou non configuré, l'action réussit quand même et l'email peut ne pas partir — sans erreur visible pour vous. Vérifiez les spams des destinataires avant de conclure qu'un envoi a échoué.

| Déclencheur | Destinataire | Objet |
|-------------|--------------|-------|
| Réservation créée sur le site public | Client | « Confirmation de votre réservation WT-XXXXXX » |
| Réservation créée sur le site public | Équipe | « [Réservation] WT-XXXXXX — {nom} » |
| **Changement de statut d'une réservation (dashboard)** | Client | « Votre réservation WT-XXXXXX est confirmée / annulée / terminée » |
| Demande de contact envoyée sur le site public | Visiteur | « Nous avons bien reçu votre demande — Wonder Tours » |
| Demande de contact envoyée sur le site public | Équipe (réponse dirigée vers le visiteur) | « [Contact] {type} — {nom} » |
| Changement de statut d'une demande de contact (dashboard) | — | Aucun email (suivi interne) |
| **Réponse à une demande (dashboard, bouton « Envoyer la réponse »)** | Visiteur | Objet « Re: … » — la demande passe ensuite en « Répondue » |
| Témoignage laissé par un visiteur (site public) | Équipe | « [Témoignage] {nom} — {note}/5 » (avis publié immédiatement) |
| Création d'un compte (dashboard, admin) | Nouvel utilisateur | « Votre compte Wonder Tours est prêt » (sans mot de passe) |
| Mot de passe oublié | Utilisateur (si compte actif) | « Réinitialisation de votre mot de passe — Wonder Tours » (lien 60 min, usage unique) |
| Réinitialisation réussie | Utilisateur | « Votre mot de passe a été modifié — Wonder Tours » |

---

## 18. Visibilité sur le site public : quand un changement apparaît-il ?

Le site public lit le contenu du dashboard **à chaque affichage** : il n'y a pas d'étape « publier le site » à effectuer dans le dashboard. En pratique :

- Un circuit **Actif**, un article **Publié**, un témoignage **Actif**, une destination/catégorie/service **Actif**, un paramètre enregistré : visibles sur le site dès l'enregistrement. **Actualisez la page publique** (souvent le navigateur garde une copie en cache) pour contrôler le résultat.
- À l'inverse, **Désactiver** / **Dépublier** retire l'élément du site immédiatement à l'actualisation suivante.
- Les listes publiques n'affichent que les éléments actifs/publiés : un élément « inactif » ou « brouillon » reste visible dans le dashboard mais pas sur le site.

> 💡 Si un changement ne se reflète pas malgré l'actualisation, patientez quelques minutes puis réessayez ; si le problème persiste, contactez l'équipe technique en précisant la page et l'action effectuées.

---

## 19. Bonnes pratiques

1. **Préférez désactiver à supprimer** : un circuit retiré du site par « Désactiver » peut revenir en un clic ; une suppression est définitive.
2. **Travaillez en brouillon sur le blog** : avancez sur un article non publié, puis cliquez sur **« Publier »** quand il est prêt.
3. **Renseignez les textes alternatifs** de chaque image uploadée (accessibilité + référencement).
4. **Complétez les champs anglais** via DeepL puis relisez-les (§16) — une traduction automatique ne remplace pas une relecture.
5. **Ne renommez pas un élément publié sans réfléchir** : titre/nom modifié = nouvelle adresse publique (§5, §9).
6. **Traitez les demandes de contact sous 24-48 h** : l'accusé de réception promet ce délai aux visiteurs.
7. **Utilisez les statuts avec rigueur** : ce sont la mémoire de l'équipe ; pour les réservations, le statut déclenche l'email au client (§11).
8. **Modérez les témoignages régulièrement** : relisez chaque nouvel avis (notification email), cochez « Vérifié » ou masquez/supprimez si besoin (§10).
9. **Déconnectez-vous** sur tout ordinateur partagé (§1).

---

## 20. Dépannage

| Problème | Solution |
|----------|----------|
| Je suis renvoyé vers la page de connexion | Session expirée (7 jours), cookie effacé, ou compte désactivé par un administrateur : reconnectez-vous |
| « Email ou mot de passe incorrect » | Vérifiez la saisie (l'email est insensible à la casse) ; compte désactivé = même message ; en cas d'oubli, « Mot de passe oublié ? » |
| « Trop de tentatives. Réessayez plus tard. » | Trop d'essais (connexion / mot de passe oublié / réinitialisation) depuis votre IP : patientez ~15 minutes |
| Je ne vois pas le menu « Utilisateurs » | Normal : réservé aux administrateurs (§3) |
| Un clic sur Enregistrer / 🗑 est refusé (⚠ rouge) | Votre rôle ne permet pas l'action (lecteur en écriture, ou éditeur qui supprime une réservation/demande) : survolez le ⚠ pour lire le motif ; demandez à un administrateur |
| Le bouton « Traduire en anglais » échoue | Service DeepL non configuré ou momentanément indisponible : réessayez plus tard ou saisissez les textes EN à la main (§16) |
| L'image refuse de s'uploader | Format (JPEG, PNG, WebP, GIF, SVG), taille (5 Mo max), dimensions (4000 px max pour JPEG/PNG/WebP) |
| Le lien de réinitialisation est refusé | Expiré (1 h), déjà utilisé, ou URL incomplète (jeton manquant) : demandez un nouveau lien |
| L'email de réinitialisation n'arrive pas | Vérifiez les spams ; le message à l'écran s'affiche même si l'adresse est inconnue — vérifiez l'orthographe de l'email et que le compte est actif |
| Un élément introuvable dans une liste | Vérifiez le mot saisi dans le champ de recherche de la liste ; les listes Catégories / Catégories blog n'ont pas de recherche (§2) |
| Un témoignage soumis n'apparaît pas sur le site | Les avis visiteurs sont publiés immédiatement : actualisez la page. S'il reste invisible, il a été masqué dans le dashboard (case « Actif » décochée, §10) |
| Un changement n'apparaît pas sur le site public | Actualisez la page publique ; vérifiez qu'il est bien « Actif » / « Publié » (§18) |

### Besoin d'aide ?

Contactez l'équipe technique en décrivant : la page où vous étiez, l'action effectuée, le message d'erreur éventuel — une capture d'écran aide beaucoup.

---

## 21. Checklists

### Publier un nouveau circuit

1. (Si besoin) Créez la **destination** et les **catégories** (§6-§7), uploadez l'image principale dans la **médiathèque** (§13).
2. **Circuits → « Nouveau circuit »** : titre FR + prix obligatoires, textes FR complets.
3. **« Traduire en anglais (DeepL) »**, relisez les champs EN.
4. Programme (une ligne par jour), points forts / inclus / non inclus (un par ligne), destination, devise, image, catégories.
5. **Actif** coché (et « À la une » si mise en avant) → **« Enregistrer »** → vérifiez sur le site public après actualisation.

### Traiter une réservation

1. **Réservations** : repérez la référence `WT-XXXXXX`, le client, la date et le prix.
2. Contactez le client si besoin, puis cliquez **« Confirmer »** (un email part automatiquement), **« Annuler »** ou, après le voyage, **« Marquer terminé »**.
3. Suppression définitive : administrateur uniquement.

### Traiter une demande de contact

1. **Contact** : cliquez **« En cours »** pour marquer la prise en charge.
2. Répondez au visiteur à l'adresse affichée (délai 24-48 h) — aucun email automatique n'est envoyé par le changement de statut.
3. Cliquez **« Répondre »**, puis **« Clôturer »** quand le dossier est terminé.

### Modérer un nouvel avis

1. **Témoignages** : relisez l'avis reçu (vous avez aussi reçu l'email « [Témoignage] … »).
2. ✏️ **Modifier** : corrigez la traduction EN si besoin, cochez **« Vérifié »** si l'avis est authentique, **« À la une »** pour le mettre en avant.
3. Contenu inapproprié : décochez **« Actif »** (masqué) ou 🗑 **Supprimer**.

---

*Wonder Tours and Services — Ouidah, Bénin · wondertoursandservices.com*

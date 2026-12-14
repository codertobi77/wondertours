/**
 * Configuration Mapbox (rendu des cartes publique et dashboard).
 *
 * Le token public `pk.` provient de la variable d'environnement
 * `NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN` (Vercel → Settings → Environment
 * Variables, environnements Production + Preview ; en local, `.env.local`).
 * Il n'est pas commité : GitHub le détecte comme secret dans l'historique.
 * Recommandé en production : un token restreint aux URLs du site
 * (account.mapbox.com → Access tokens → URL restrictions) plutôt que le
 * token par défaut du compte, réutilisable par quiconque le copie depuis
 * le bundle JS. Sans variable définie, les cartes affichent leur repli.
 */
export const MAPBOX_ACCESS_TOKEN =
  process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN ?? "";

export const MAPBOX_STREETS_STYLE = "mapbox://styles/mapbox/streets-v12";
export const MAPBOX_SATELLITE_STYLE =
  "mapbox://styles/mapbox/satellite-streets-v12";

/** Source d'élévation (relief 3D), ajoutée à la demande uniquement. */
export const MAPBOX_TERRAIN_SOURCE_ID = "wt-terrain-source";
export const MAPBOX_TERRAIN_SOURCE_URL =
  "mapbox://mapbox.mapbox-terrain-dem-v1";
export const MAPBOX_TERRAIN_EXAGGERATION = 1.4;

/** Couche d'immeubles en extrusion 3D (mode 3D du sélecteur), à la demande. */
export const MAPBOX_BUILDINGS_LAYER_ID = "wt-buildings-3d";

/** Hôtes à préconnecter (le premier rendu de carte les sollicite). */
export const MAPBOX_PRECONNECT_HOSTS = [
  "https://api.mapbox.com",
  "https://events.mapbox.com",
] as const;

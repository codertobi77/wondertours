/**
 * Localisation de Wonder Tours and Services sur Google Maps.
 *
 * Source de vérité : les paramètres `map_latitude` / `map_longitude` /
 * `map_zoom` de la table `settings` (modifiables depuis le dashboard,
 * groupe « Localisation »). Tant qu'ils ne sont pas renseignés, on retombe
 * sur la carte statique historique (`SITE_CONFIG.map.embedUrl`).
 *
 * Les cartes (page Contact et dashboard) sont rendues avec Mapbox GL JS :
 * marqueur réellement déplaçable côté dashboard, vue centrée sur ces
 * coordonnées côté public (`resolveMapView`). Les conversions pixels ↔
 * coordonnées ci-dessous (Web Mercator) restent utilisées pour les
 * déplacements fins au clavier, indépendamment du fond de carte.
 * L'ancien embed Google Maps (`resolveMapEmbedUrl`) ne subsiste qu'en
 * repli pour les données footer historiques.
 */
import { SITE_CONFIG } from "@/lib/constants";

export const MAP_LATITUDE_KEY = "map_latitude";
export const MAP_LONGITUDE_KEY = "map_longitude";
export const MAP_ZOOM_KEY = "map_zoom";

export const MIN_MAP_ZOOM = 3;
export const MAX_MAP_ZOOM = 19;
export const DEFAULT_MAP_ZOOM = 15;

/** Extrait les coordonnées du centre de l'embed historique (!2d=lng, !3d=lat). */
export function parseEmbedCoordinates(
  embedUrl: string
): { latitude: number; longitude: number } | null {
  const longitude = /!2d(-?\d+(?:\.\d+)?)/.exec(embedUrl)?.[1];
  const latitude = /!3d(-?\d+(?:\.\d+)?)/.exec(embedUrl)?.[1];
  if (latitude === undefined || longitude === undefined) return null;
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!isValidLatitude(lat) || !isValidLongitude(lng)) return null;
  return { latitude: lat, longitude: lng };
}

const embedded = parseEmbedCoordinates(SITE_CONFIG.map.embedUrl);

/** Coordonnées par défaut : celles de la carte historique du site. */
export const DEFAULT_MAP_LATITUDE = embedded?.latitude ?? 6.123457;
export const DEFAULT_MAP_LONGITUDE = embedded?.longitude ?? 2.123457;

export function isValidLatitude(value: number): boolean {
  return Number.isFinite(value) && value >= -90 && value <= 90;
}

export function isValidLongitude(value: number): boolean {
  return Number.isFinite(value) && value >= -180 && value <= 180;
}

/**
 * Parse une coordonnée saisie (nombre ou chaîne, virgule décimale acceptée).
 * Retourne null si invalide ou hors [min, max].
 */
export function parseCoordinate(
  value: string | number | null | undefined,
  min: number,
  max: number
): number | null {
  if (value === null || value === undefined) return null;
  const text = typeof value === "string" ? value.trim().replace(",", ".") : "";
  if (typeof value === "string" && text === "") return null;
  const parsed = typeof value === "number" ? value : Number(text);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return null;
  return parsed;
}

export function parseLatitude(
  value: string | number | null | undefined
): number | null {
  return parseCoordinate(value, -90, 90);
}

export function parseLongitude(
  value: string | number | null | undefined
): number | null {
  return parseCoordinate(value, -180, 180);
}

/** Zoom entier borné à [MIN_MAP_ZOOM, MAX_MAP_ZOOM] (défaut si illisible). */
export function clampMapZoom(
  value: string | number | null | undefined
): number {
  const text = typeof value === "string" ? value.trim() : "";
  if (value === null || value === undefined || (typeof value === "string" && text === "")) {
    return DEFAULT_MAP_ZOOM;
  }
  const parsed = typeof value === "number" ? value : Number(text);
  if (!Number.isFinite(parsed)) return DEFAULT_MAP_ZOOM;
  return Math.min(MAX_MAP_ZOOM, Math.max(MIN_MAP_ZOOM, Math.round(parsed)));
}

/** Formate une coordonnée pour stockage en paramètre (6 décimales ≈ 0,1 m). */
export function coordinateToSettingValue(value: number): string {
  return String(Number(value.toFixed(6)));
}

/**
 * URL d'embed Google Maps (sans clé API) centrée sur un point donné.
 * Retourne null si les coordonnées sont invalides.
 */
export function buildGoogleMapsEmbedUrl(
  latitude: number,
  longitude: number,
  zoom: string | number | null | undefined = DEFAULT_MAP_ZOOM
): string | null {
  if (!isValidLatitude(latitude) || !isValidLongitude(longitude)) return null;
  const params = new URLSearchParams({
    q: `${latitude},${longitude}`,
    z: String(clampMapZoom(zoom)),
    output: "embed",
  });
  return `https://www.google.com/maps?${params.toString()}`;
}

/**
 * URL de la carte à afficher : construite depuis les paramètres sauvegardés
 * si présents et valides, sinon l'embed statique historique.
 */
export function resolveMapEmbedUrl(
  settings: Record<string, string | null | undefined>
): string {
  const latitude = parseLatitude(settings[MAP_LATITUDE_KEY]);
  const longitude = parseLongitude(settings[MAP_LONGITUDE_KEY]);
  if (latitude === null || longitude === null) {
    return SITE_CONFIG.map.embedUrl;
  }
  return (
    buildGoogleMapsEmbedUrl(
      latitude,
      longitude,
      settings[MAP_ZOOM_KEY]
    ) ?? SITE_CONFIG.map.embedUrl
  );
}

export interface LatLng {
  latitude: number;
  longitude: number;
}

/** Vue de carte résolue (coordonnées + zoom toujours valides). */
export interface MapView extends LatLng {
  zoom: number;
}

/**
 * Vue à afficher depuis les paramètres sauvegardés : coordonnées `map_*`
 * si présentes et valides, sinon celles de la carte historique
 * (`DEFAULT_MAP_*`), zoom borné. Utilisée par les cartes Mapbox
 * (page Contact et dashboard).
 */
export function resolveMapView(
  settings: Record<string, string | null | undefined>
): MapView {
  return {
    latitude: parseLatitude(settings[MAP_LATITUDE_KEY]) ?? DEFAULT_MAP_LATITUDE,
    longitude:
      parseLongitude(settings[MAP_LONGITUDE_KEY]) ?? DEFAULT_MAP_LONGITUDE,
    zoom: clampMapZoom(settings[MAP_ZOOM_KEY]),
  };
}

/** Lien « Itinéraire » vers le point (Google Maps, universel). */
export function buildDirectionsUrl(latitude: number, longitude: number): string | null {
  if (!isValidLatitude(latitude) || !isValidLongitude(longitude)) return null;
  const params = new URLSearchParams({
    api: "1",
    destination: `${latitude},${longitude}`,
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

const TILE_SIZE = 256;
const MAX_MERCATOR_LATITUDE = 85.05112878;

function worldSize(zoom: number): number {
  return TILE_SIZE * 2 ** zoom;
}

function normalizeLongitude(longitude: number): number {
  return ((((longitude + 180) % 360) + 360) % 360) - 180;
}

/**
 * Coordonnées du point situé à (dxPx, dyPx) pixels du centre de la carte
 * (projection Web Mercator de Google Maps, tuiles de 256 px).
 */
export function latLngFromPixelOffset(
  center: LatLng,
  zoom: number,
  dxPx: number,
  dyPx: number
): LatLng {
  const size = worldSize(zoom);
  const centerX = ((normalizeLongitude(center.longitude) + 180) / 360) * size;
  const centerLatRad = (center.latitude * Math.PI) / 180;
  const centerY =
    ((1 -
      Math.log(
        Math.tan(centerLatRad) + 1 / Math.cos(centerLatRad)
      ) /
        Math.PI) /
      2) *
    size;

  const x = centerX + dxPx;
  const y = centerY + dyPx;
  const longitude = normalizeLongitude((x / size) * 360 - 180);
  const latitude =
    (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / size))) * 180) / Math.PI;

  return {
    latitude: Math.min(
      MAX_MERCATOR_LATITUDE,
      Math.max(-MAX_MERCATOR_LATITUDE, latitude)
    ),
    longitude,
  };
}

/** Inverse de `latLngFromPixelOffset` : décalage en pixels depuis le centre. */
export function pixelOffsetFromLatLng(
  center: LatLng,
  target: LatLng,
  zoom: number
): { dxPx: number; dyPx: number } {
  const size = worldSize(zoom);
  const toWorldY = (latitude: number) => {
    const latRad = (latitude * Math.PI) / 180;
    return (
      ((1 -
        Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) /
        2) *
      size
    );
  };
  // Écart de longitude ramené à [-180, 180] pour traverser l'antiméridien.
  const lngDelta = normalizeLongitude(target.longitude - center.longitude);
  return {
    dxPx: (lngDelta / 360) * size,
    dyPx: toWorldY(target.latitude) - toWorldY(center.latitude),
  };
}

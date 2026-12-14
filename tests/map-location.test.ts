import { describe, expect, test } from "bun:test";
import { SITE_CONFIG } from "@/lib/constants";
import {
  buildDirectionsUrl,
  buildGoogleMapsEmbedUrl,
  clampMapZoom,
  DEFAULT_MAP_LATITUDE,
  DEFAULT_MAP_LONGITUDE,
  DEFAULT_MAP_ZOOM,
  latLngFromPixelOffset,
  parseCoordinate,
  parseEmbedCoordinates,
  parseLatitude,
  parseLongitude,
  pixelOffsetFromLatLng,
  resolveMapEmbedUrl,
  resolveMapView,
} from "@/lib/map-location";

const OUIDAH = { latitude: 6.3501, longitude: 2.263 };
const close = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;

describe("parseEmbedCoordinates / valeurs par défaut", () => {
  test("extrait lat/lng de l'embed historique", () => {
    const parsed = parseEmbedCoordinates(SITE_CONFIG.map.embedUrl);
    expect(parsed).not.toBeNull();
    expect(parsed!.latitude).toBeCloseTo(6.1234567890123456, 12);
    expect(parsed!.longitude).toBeCloseTo(2.1234567890123456, 12);
    expect(DEFAULT_MAP_LATITUDE).toBe(parsed!.latitude);
    expect(DEFAULT_MAP_LONGITUDE).toBe(parsed!.longitude);
  });

  test("URL sans coordonnées → null", () => {
    expect(parseEmbedCoordinates("https://example.com/?x=1")).toBeNull();
  });
});

describe("parseCoordinate / latitude / longitude / zoom", () => {
  test("accepte nombre, chaîne et virgule décimale", () => {
    expect(parseLatitude("6,3501")).toBe(6.3501);
    expect(parseLongitude(2.263)).toBe(2.263);
    expect(parseLatitude(" -6.35 ")).toBe(-6.35);
  });

  test("rejette hors bornes et illisibles", () => {
    expect(parseLatitude(91)).toBeNull();
    expect(parseLatitude(-90.1)).toBeNull();
    expect(parseLongitude(181)).toBeNull();
    expect(parseCoordinate("abc", -90, 90)).toBeNull();
    expect(parseCoordinate("", -90, 90)).toBeNull();
    expect(parseCoordinate(null, -90, 90)).toBeNull();
    expect(parseLatitude(Number.NaN)).toBeNull();
  });

  test("bornes incluses", () => {
    expect(parseLatitude(90)).toBe(90);
    expect(parseLongitude(-180)).toBe(-180);
  });

  test("clampMapZoom borne et arrondit, défaut si illisible", () => {
    expect(clampMapZoom(15)).toBe(15);
    expect(clampMapZoom(1)).toBe(3);
    expect(clampMapZoom(99)).toBe(19);
    expect(clampMapZoom("16.7")).toBe(17);
    expect(clampMapZoom("abc")).toBe(15);
    expect(clampMapZoom(undefined)).toBe(15);
  });
});

describe("buildGoogleMapsEmbedUrl", () => {
  test("construit l'URL embed centrée sur le point", () => {
    const url = buildGoogleMapsEmbedUrl(6.3501, 2.263, 16);
    expect(url).toBe(
      "https://www.google.com/maps?q=6.3501%2C2.263&z=16&output=embed"
    );
  });

  test("zoome borné, défaut si absent", () => {
    expect(buildGoogleMapsEmbedUrl(6.35, 2.263, 99)).toContain("z=19");
    expect(buildGoogleMapsEmbedUrl(6.35, 2.263)).toContain("z=15");
  });

  test("coordonnées invalides → null", () => {
    expect(buildGoogleMapsEmbedUrl(91, 2)).toBeNull();
    expect(buildGoogleMapsEmbedUrl(6, 181)).toBeNull();
    expect(buildGoogleMapsEmbedUrl(Number.NaN, 2)).toBeNull();
  });
});

describe("resolveMapEmbedUrl", () => {
  test("paramètres map_* valides → URL construite", () => {
    expect(
      resolveMapEmbedUrl({
        map_latitude: "6.3501",
        map_longitude: "2.263",
        map_zoom: "17",
      })
    ).toBe("https://www.google.com/maps?q=6.3501%2C2.263&z=17&output=embed");
  });

  test("absents ou invalides → embed statique historique", () => {
    const fallback = SITE_CONFIG.map.embedUrl;
    expect(resolveMapEmbedUrl({})).toBe(fallback);
    expect(resolveMapEmbedUrl({ map_latitude: "6.35" })).toBe(fallback);
    expect(
      resolveMapEmbedUrl({ map_latitude: "abc", map_longitude: "2.26" })
    ).toBe(fallback);
    expect(
      resolveMapEmbedUrl({ map_latitude: "91", map_longitude: "2.26" })
    ).toBe(fallback);
  });

  test("zoom illisible → zoom par défaut, pas le repli statique", () => {
    expect(
      resolveMapEmbedUrl({
        map_latitude: "6.3501",
        map_longitude: "2.263",
        map_zoom: "abc",
      })
    ).toContain("z=15");
  });
});

describe("resolveMapView (cartes Mapbox)", () => {
  test("paramètres map_* valides → vue exacte", () => {
    expect(
      resolveMapView({
        map_latitude: "6.3501",
        map_longitude: "2.263",
        map_zoom: "17",
      })
    ).toEqual({ latitude: 6.3501, longitude: 2.263, zoom: 17 });
  });

  test("absents → coordonnées historiques et zoom par défaut", () => {
    expect(resolveMapView({})).toEqual({
      latitude: DEFAULT_MAP_LATITUDE,
      longitude: DEFAULT_MAP_LONGITUDE,
      zoom: DEFAULT_MAP_ZOOM,
    });
  });

  test("coordonnée invalide → repli par coordonnée, zoom borné", () => {
    const view = resolveMapView({
      map_latitude: "abc",
      map_longitude: "2.263",
      map_zoom: "99",
    });
    expect(view.latitude).toBe(DEFAULT_MAP_LATITUDE);
    expect(view.longitude).toBe(2.263);
    expect(view.zoom).toBe(19);
  });
});

describe("buildDirectionsUrl", () => {
  test("lien itinéraire vers le point", () => {
    expect(buildDirectionsUrl(6.3501, 2.263)).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=6.3501%2C2.263"
    );
  });

  test("coordonnées invalides → null", () => {
    expect(buildDirectionsUrl(91, 2)).toBeNull();
    expect(buildDirectionsUrl(6, Number.NaN)).toBeNull();
  });
});

describe("conversion pixels ↔ coordonnées (Web Mercator)", () => {
  test("décalage nul = centre inchangé, à tout zoom", () => {
    for (const zoom of [3, 15, 19]) {
      const point = latLngFromPixelOffset(OUIDAH, zoom, 0, 0);
      expect(close(point.latitude, OUIDAH.latitude)).toBe(true);
      expect(close(point.longitude, OUIDAH.longitude)).toBe(true);
    }
  });

  test("aller-retour exact aux zooms usuels", () => {
    for (const zoom of [10, 15, 17]) {
      const target = latLngFromPixelOffset(OUIDAH, zoom, 137, -84);
      const back = pixelOffsetFromLatLng(OUIDAH, target, zoom);
      expect(close(back.dxPx, 137, 1e-6)).toBe(true);
      expect(close(back.dyPx, -84, 1e-6)).toBe(true);
    }
  });

  test("au zoom 0, 64 px vers l'est = +90° de longitude", () => {
    const point = latLngFromPixelOffset(
      { latitude: 0, longitude: 0 },
      0,
      64,
      0
    );
    expect(close(point.longitude, 90)).toBe(true);
    expect(close(point.latitude, 0)).toBe(true);
  });

  test("glisser vers le haut augmente la latitude, vers la droite la longitude", () => {
    const north = latLngFromPixelOffset(OUIDAH, 16, 0, -100);
    const east = latLngFromPixelOffset(OUIDAH, 16, 100, 0);
    expect(north.latitude).toBeGreaterThan(OUIDAH.latitude);
    expect(close(north.longitude, OUIDAH.longitude)).toBe(true);
    expect(east.longitude).toBeGreaterThan(OUIDAH.longitude);
    expect(close(east.latitude, OUIDAH.latitude)).toBe(true);
  });

  test("un pixel à zoom 17 vaut environ 1,19 m à l'équateur", () => {
    // 156543,03392 / 2^17 ≈ 1,194 m/px (longitude, à lat 0).
    const east = latLngFromPixelOffset(
      { latitude: 0, longitude: 0 },
      17,
      1,
      0
    );
    const meters = (east.longitude / 360) * 40075016.686;
    expect(meters).toBeCloseTo(1.194, 2);
  });

  test("traverse l'antiméridien sans sauter", () => {
    const point = latLngFromPixelOffset(
      { latitude: 0, longitude: 179.9 },
      10,
      500,
      0
    );
    expect(point.longitude).toBeLessThan(0);
    expect(point.longitude).toBeGreaterThan(-180);
  });
});

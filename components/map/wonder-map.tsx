"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as MapboxMap, Marker as MapboxMarker } from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import "./wonder-map.css";
import { MapPin } from "lucide-react";
import { SITE_CONFIG } from "@/lib/constants";
import {
  MAPBOX_ACCESS_TOKEN,
  MAPBOX_BUILDINGS_LAYER_ID,
  MAPBOX_PRECONNECT_HOSTS,
  MAPBOX_SATELLITE_STYLE,
  MAPBOX_STREETS_STYLE,
  MAPBOX_TERRAIN_EXAGGERATION,
  MAPBOX_TERRAIN_SOURCE_ID,
  MAPBOX_TERRAIN_SOURCE_URL,
} from "@/lib/map-config";
import {
  buildDirectionsUrl,
  coordinateToSettingValue,
  type LatLng,
} from "@/lib/map-location";

export interface WonderMapProps {
  mode: "display" | "editor";
  latitude: number;
  longitude: number;
  zoom: number;
  /** Adresse affichée dans la popup (mode display). */
  address?: string;
  locale?: "fr" | "en";
  className?: string;
  /** Dashboard uniquement : remontée des déplacements du marqueur / zoom. */
  onLocationChange?: (location: LatLng & { zoom: number }) => void;
}

type StyleMode = "streets" | "satellite";

const FR_LOCALE = {
  "AttributionControl.ToggleAttribution": "Afficher les attributions",
  "FullscreenControl.Enter": "Plein écran",
  "FullscreenControl.Exit": "Quitter le plein écran",
  "LogoControl.Title": "Mapbox",
  "Map.Title": "Carte Mapbox",
  "NavigationControl.ResetBearing": "Réinitialiser l'orientation",
  "NavigationControl.ZoomIn": "Zoomer",
  "NavigationControl.ZoomOut": "Dézoomer",
  "ScrollZoomBlocker.CtrlMessage":
    "Utilisez Ctrl + molette pour zoomer sur la carte",
  "ScrollZoomBlocker.CmdMessage":
    "Utilisez Cmd + molette pour zoomer sur la carte",
  "TouchPanBlocker.Message":
    "Utilisez deux doigts pour déplacer la carte",
} as const;

const PIN_SVG = `<svg width="38" height="38" viewBox="0 0 24 24" fill="#dc2626" stroke="#ffffff" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3" fill="#ffffff" stroke="none"/></svg>`;

/** Préconnexion aux hôtes Mapbox, une seule fois pour toute la page. */
let preconnected = false;
function preconnectMapboxHosts() {
  if (preconnected || typeof document === "undefined") return;
  preconnected = true;
  for (const href of MAPBOX_PRECONNECT_HOSTS) {
    const link = document.createElement("link");
    link.rel = "preconnect";
    link.href = href;
    link.crossOrigin = "anonymous";
    document.head.appendChild(link);
  }
}

/**
 * Carte Mapbox partagée (page Contact + sélecteur du dashboard).
 *
 * Optimisations de rendu : le module `mapbox-gl` est chargé à la demande
 * (import dynamique, hors bundle initial de la page) et la carte n'est
 * créée que lorsque son conteneur approche du viewport ; une seule
 * instance vit ensuite toute la durée du composant — les changements de
 * coordonnées/zoom passent par `jumpTo`/`setLngLat`, jamais par une
 * recréation. Tuiles : `refreshExpiredTiles: false` (pas de re-téléchargement
 * à l'expiration), cache borné, `antialias: false`, fondu court.
 * Relief et bâtiments 3D, plus lourds, ne sont chargés que si le mode 3D
 * est activé.
 */
export function WonderMap({
  mode,
  latitude,
  longitude,
  zoom,
  address,
  locale = "fr",
  className = "",
  onLocationChange,
}: WonderMapProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapboxMap | null>(null);
  const markerRef = useRef<MapboxMarker | null>(null);
  const mapLoadedRef = useRef(false);
  const draggingRef = useRef(false);
  const dragRafRef = useRef<number | null>(null);
  const lastCommittedRef = useRef<LatLng & { zoom: number }>({
    latitude,
    longitude,
    zoom,
  });
  const currentStyleRef = useRef<StyleMode>("streets");
  const styleModeRef = useRef<StyleMode>("streets");
  const threeDRef = useRef(false);
  const propsRef = useRef({ latitude, longitude, zoom, address, locale, mode, onLocationChange });

  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [styleMode, setStyleMode] = useState<StyleMode>("streets");
  const [threeD, setThreeD] = useState(false);

  // Refs « dernières valeurs » pour les callbacks d'événements Mapbox.
  useEffect(() => {
    propsRef.current = { latitude, longitude, zoom, address, locale, mode, onLocationChange };
    styleModeRef.current = styleMode;
    threeDRef.current = threeD;
  });

  useEffect(preconnectMapboxHosts, []);

  useEffect(() => {
    let cancelled = false;
    let observer: IntersectionObserver | null = null;
    let resizeObserver: ResizeObserver | null = null;

    const commit = (loc: LatLng, nextZoom: number) => {
      const last = lastCommittedRef.current;
      if (
        Math.abs(last.latitude - loc.latitude) < 1e-7 &&
        Math.abs(last.longitude - loc.longitude) < 1e-7 &&
        Math.abs(last.zoom - nextZoom) < 0.01
      ) {
        return;
      }
      lastCommittedRef.current = { ...loc, zoom: nextZoom };
      propsRef.current.onLocationChange?.({ ...loc, zoom: nextZoom });
    };

    const init = async () => {
      const container = containerRef.current;
      if (!container || cancelled) return;
      try {
        const mapboxgl = await import("mapbox-gl");
        if (cancelled || !containerRef.current) return;
        if (!MAPBOX_ACCESS_TOKEN || !webglAvailable()) {
          setFailed(true);
          return;
        }
        const p = propsRef.current;
        const isEditor = p.mode === "editor";
        const map = new mapboxgl.Map({
          container,
          accessToken: MAPBOX_ACCESS_TOKEN,
          style: MAPBOX_STREETS_STYLE,
          center: [p.longitude, p.latitude],
          zoom: p.zoom,
          pitch: 0,
          bearing: 0,
          antialias: false,
          fadeDuration: 120,
          refreshExpiredTiles: false,
          maxTileCacheSize: 128,
          language: p.locale === "en" ? "en" : "fr",
          locale: p.locale === "en" ? undefined : FR_LOCALE,
          attributionControl: false,
          cooperativeGestures: !isEditor,
          dragRotate: isEditor,
          touchPitch: isEditor,
          keyboard: true,
          maxZoom: 20,
        });
        mapRef.current = map;
        currentStyleRef.current = "streets";

        // Le canvas suit la taille réelle du conteneur (panneau
        // replié, rotation, chargement tardif des polices…).
        if (typeof ResizeObserver !== "undefined") {
          resizeObserver = new ResizeObserver(() => {
            if (!cancelled) map.resize();
          });
          resizeObserver.observe(container);
        }

        map.addControl(
          new mapboxgl.AttributionControl({ compact: true }),
          "bottom-right"
        );
        map.addControl(
          new mapboxgl.NavigationControl({ visualizePitch: true }),
          "bottom-right"
        );
        map.addControl(new mapboxgl.ScaleControl({ unit: "metric" }), "bottom-left");
        if (isEditor) {
          map.addControl(new mapboxgl.FullscreenControl(), "bottom-right");
        }

        const markerEl = document.createElement("div");
        markerEl.className = `wt-map-marker${isEditor ? " wt-map-marker--draggable" : ""}`;
        markerEl.innerHTML = PIN_SVG;
        const marker = new mapboxgl.Marker({
          element: markerEl,
          anchor: "bottom",
          draggable: isEditor,
        })
          .setLngLat([p.longitude, p.latitude])
          .addTo(map);
        markerRef.current = marker;

        if (!isEditor) {
          const popup = buildPopup(mapboxgl, propsRef.current);
          marker.setPopup(popup);
        } else {
          // Recherche d'adresse (éditeur uniquement, chargée à la demande ;
          // un échec ici ne doit pas empêcher la carte de fonctionner).
          try {
            const { default: MapboxGeocoder } = await import(
              "@mapbox/mapbox-gl-geocoder"
            );
            if (cancelled || !mapRef.current) return;
            const geocoder = new MapboxGeocoder({
              accessToken: MAPBOX_ACCESS_TOKEN,
              marker: false,
              language: p.locale === "en" ? "en" : "fr",
              placeholder:
                p.locale === "en" ? "Search an address…" : "Rechercher une adresse…",
              proximity: { longitude: p.longitude, latitude: p.latitude },
              flyTo: false,
            });
            geocoder.on("result", (e) => {
              const center = e.result.center as [number, number];
              const [lng, lat] = center;
              marker.setLngLat([lng, lat]);
              map.easeTo({
                center: [lng, lat],
                zoom: Math.max(map.getZoom(), 15),
                duration: 1000,
              });
              commit({ latitude: lat, longitude: lng }, map.getZoom());
            });
            map.addControl(geocoder, "top-left");
          } catch {
            // Géocodeur indisponible : glisser-déposer et clic suffisent.
          }
        }

        marker.on("dragstart", () => {
          draggingRef.current = true;
        });
        marker.on("drag", () => {
          if (dragRafRef.current !== null) return;
          dragRafRef.current = requestAnimationFrame(() => {
            dragRafRef.current = null;
            const lngLat = marker.getLngLat();
            commit(
              { latitude: lngLat.lat, longitude: lngLat.lng },
              map.getZoom()
            );
          });
        });
        marker.on("dragend", () => {
          draggingRef.current = false;
          const lngLat = marker.getLngLat();
          commit({ latitude: lngLat.lat, longitude: lngLat.lng }, map.getZoom());
        });

        if (isEditor) {
          // Déplacement fin au clavier (flèches = ~12 px, Maj = ~60 px).
          markerEl.tabIndex = 0;
          markerEl.setAttribute(
            "aria-label",
            "Marqueur de localisation : glissez-le, cliquez sur la carte, ou utilisez les flèches du clavier"
          );
          markerEl.addEventListener("keydown", (e) => {
            const step = e.shiftKey ? 60 : 12;
            const moves: Record<string, [number, number]> = {
              ArrowLeft: [-step, 0],
              ArrowRight: [step, 0],
              ArrowUp: [0, -step],
              ArrowDown: [0, step],
            };
            const move = moves[e.key];
            if (!move) return;
            e.preventDefault();
            const point = map.project(marker.getLngLat());
            const target = map.unproject([
              point.x + move[0],
              point.y + move[1],
            ]);
            marker.setLngLat(target);
            commit({ latitude: target.lat, longitude: target.lng }, map.getZoom());
          });

          map.on("click", (e) => {
            if (e.originalEvent.target !== map.getCanvas()) return;
            marker.setLngLat(e.lngLat);
            commit(
              { latitude: e.lngLat.lat, longitude: e.lngLat.lng },
              map.getZoom()
            );
          });
          map.on("zoomend", () => {
            const lngLat = marker.getLngLat();
            commit({ latitude: lngLat.lat, longitude: lngLat.lng }, map.getZoom());
          });
        }

        map.on("load", () => {
          if (cancelled) return;
          mapLoadedRef.current = true;
          setReady(true);
          if (threeDRef.current) apply3DHelper(map, true);
          // Le conteneur a pu changer de taille depuis la création (onglet,
          // police…) : forcer un recalcul une fois le style prêt.
          map.resize();
        });
        map.on("error", () => {
          if (!mapLoadedRef.current) setFailed(true);
        });

        // Changement de style demandé avant la fin du chargement initial.
        if (styleModeRef.current !== "streets") {
          currentStyleRef.current = styleModeRef.current;
          map.setStyle(
            styleModeRef.current === "satellite"
              ? MAPBOX_SATELLITE_STYLE
              : MAPBOX_STREETS_STYLE
          );
          map.once("style.load", () => {
            if (!cancelled && threeDRef.current) apply3DHelper(map, true);
          });
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    };

    const outer = outerRef.current;
    if (!outer || typeof IntersectionObserver === "undefined") {
      void init();
    } else {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            observer?.disconnect();
            observer = null;
            void init();
          }
        },
        { rootMargin: "240px", threshold: 0.05 }
      );
      observer.observe(outer);
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
      resizeObserver?.disconnect();
      if (dragRafRef.current !== null) cancelAnimationFrame(dragRafRef.current);
      markerRef.current?.remove();
      markerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
      mapLoadedRef.current = false;
    };
    // Initialisation unique au montage : les props suivantes sont
    // synchronisées par l'effet dédié ci-dessous.
  }, []);

  // Synchronisation props → carte (saisie numérique du dashboard, retour de
  // /api/settings sur la page publique) sans recréer la carte.
  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker || !mapLoadedRef.current || draggingRef.current) return;
    const current = marker.getLngLat();
    const target = { latitude, longitude, zoom };
    const last = lastCommittedRef.current;
    const samePosition =
      Math.abs(current.lat - latitude) < 1e-7 &&
      Math.abs(current.lng - longitude) < 1e-7;
    const sameZoom = Math.abs(map.getZoom() - zoom) < 0.01;
    const isOwnCommit =
      Math.abs(last.latitude - latitude) < 1e-7 &&
      Math.abs(last.longitude - longitude) < 1e-7 &&
      Math.abs(last.zoom - zoom) < 0.01;
    if (samePosition && sameZoom) return;
    if (isOwnCommit && samePosition) return;
    lastCommittedRef.current = target;
    if (!samePosition) {
      marker.setLngLat([longitude, latitude]);
      map.jumpTo({
        center: [longitude, latitude],
        ...(sameZoom ? {} : { zoom }),
      });
    } else {
      map.jumpTo({ zoom });
    }
  }, [latitude, longitude, zoom]);

  // Style (plan/satellite) + mode 3D : réappliqués après rechargement du style.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    if (styleMode === currentStyleRef.current) return;
    currentStyleRef.current = styleMode;
    const apply = () => {
      if (threeDRef.current) apply3DHelper(map, true);
    };
    map.once("style.load", apply);
    map.setStyle(
      styleMode === "satellite" ? MAPBOX_SATELLITE_STYLE : MAPBOX_STREETS_STYLE
    );
  }, [styleMode, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    const run = () => {
      if (threeD) apply3DHelper(map, true);
      else apply3DHelper(map, false);
    };
    run();
  }, [threeD, ready]);

  // Popup publique : reconstruite si l'adresse/les libellés changent.
  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker || !mapLoadedRef.current || mode === "editor") return;
    let cancelled = false;
    void import("mapbox-gl").then((mapboxgl) => {
      if (cancelled || !markerRef.current) return;
      markerRef.current.setPopup(buildPopup(mapboxgl, propsRef.current));
    });
    return () => {
      cancelled = true;
    };
  }, [address, locale, mode, ready]);

  const directionsUrl = buildDirectionsUrl(latitude, longitude);

  return (
    <div ref={outerRef} className={`relative ${className}`} aria-label={locale === "en" ? "Map of Wonder Tours and Services location" : "Carte de la localisation de Wonder Tours and Services"}>
      <div ref={containerRef} className="wt-map-container absolute inset-0" />

      {!ready && !failed && (
        <div className="pointer-events-none absolute inset-0 animate-pulse bg-gradient-to-br from-sky-100 via-emerald-50 to-amber-50" aria-hidden="true" />
      )}

      {failed ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gray-50 px-6 text-center">
          <MapPin className="h-8 w-8 text-gray-400" />
          <p className="text-sm text-gray-600">
            {locale === "en"
              ? "Map unavailable. Find us at:"
              : "Carte indisponible. Retrouvez-nous ici :"}
          </p>
          {directionsUrl && (
            <a
              href={directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-semibold text-amber-700 hover:underline"
            >
              {coordinateToSettingValue(latitude)}, {coordinateToSettingValue(longitude)}
            </a>
          )}
        </div>
      ) : (
        <div className="absolute right-3 top-3 z-10 flex flex-wrap justify-end gap-2">
          <div className="flex overflow-hidden rounded-full bg-white/95 shadow-md ring-1 ring-black/5" role="group" aria-label={locale === "en" ? "Map style" : "Style de carte"}>
            <button
              type="button"
              aria-pressed={styleMode === "streets"}
              onClick={() => setStyleMode("streets")}
              className={`px-3 py-1.5 text-xs font-medium transition-colors ${styleMode === "streets" ? "bg-gray-900 text-white" : "text-gray-700 hover:bg-gray-100"}`}
            >
              {locale === "en" ? "Map" : "Plan"}
            </button>
            <button
              type="button"
              aria-pressed={styleMode === "satellite"}
              onClick={() => setStyleMode("satellite")}
              className={`px-3 py-1.5 text-xs font-medium transition-colors ${styleMode === "satellite" ? "bg-gray-900 text-white" : "text-gray-700 hover:bg-gray-100"}`}
            >
              Satellite
            </button>
          </div>
          <button
            type="button"
            aria-pressed={threeD}
            onClick={() => setThreeD((v) => !v)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium shadow-md ring-1 ring-black/5 transition-colors ${threeD ? "bg-amber-600 text-white" : "bg-white/95 text-gray-700 hover:bg-gray-100"}`}
          >
            3D
          </button>
        </div>
      )}
    </div>
  );
}

type MapboxGLModule = typeof import("mapbox-gl");

/** WebGL est requis par Mapbox GL JS ; à défaut, on affiche le repli. */
function webglAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      canvas.getContext("webgl2") ?? canvas.getContext("webgl")
    );
  } catch {
    return false;
  }
}

function buildPopup(
  mapboxgl: MapboxGLModule,
  p: { latitude: number; longitude: number; address?: string; locale?: "fr" | "en" }
) {
  const el = document.createElement("div");
  const title = document.createElement("div");
  title.className = "wt-map-popup__title";
  title.textContent = SITE_CONFIG.name;
  el.appendChild(title);
  if (p.address) {
    const addr = document.createElement("p");
    addr.className = "wt-map-popup__address";
    addr.textContent = p.address;
    el.appendChild(addr);
  }
  const url = buildDirectionsUrl(p.latitude, p.longitude);
  if (url) {
    const link = document.createElement("a");
    link.className = "wt-map-popup__link";
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = p.locale === "en" ? "Get directions →" : "Itinéraire →";
    el.appendChild(link);
  }
  const coords = document.createElement("span");
  coords.className = "wt-map-popup__coords";
  coords.textContent = `${coordinateToSettingValue(p.latitude)}, ${coordinateToSettingValue(p.longitude)}`;
  el.appendChild(coords);

  return new mapboxgl.Popup({
    offset: 30,
    closeButton: true,
    closeOnClick: false,
    maxWidth: "260px",
  }).setDOMContent(el);
}

/** Active/coupe relief + bâtiments 3D (chargés à la demande). */
function apply3DHelper(map: MapboxMap, enabled: boolean) {
  const style = map.getStyle();
  if (!style) return;
  if (enabled) {
    if (!style.sources?.[MAPBOX_TERRAIN_SOURCE_ID]) {
      map.addSource(MAPBOX_TERRAIN_SOURCE_ID, {
        type: "raster-dem",
        url: MAPBOX_TERRAIN_SOURCE_URL,
        tileSize: 512,
      });
    }
    map.setTerrain({
      source: MAPBOX_TERRAIN_SOURCE_ID,
      exaggeration: MAPBOX_TERRAIN_EXAGGERATION,
    });
    if (style.sources?.composite && !map.getLayer(MAPBOX_BUILDINGS_LAYER_ID)) {
      const firstLabel = style.layers?.find(
        (layer) =>
          layer.type === "symbol" && "layout" in layer &&
          (layer.layout as { "text-field"?: unknown } | undefined)?.["text-field"]
      )?.id;
      map.addLayer(
        {
          id: MAPBOX_BUILDINGS_LAYER_ID,
          source: "composite",
          "source-layer": "building",
          type: "fill-extrusion",
          minzoom: 14,
          paint: {
            "fill-extrusion-color": [
              "interpolate",
              ["linear"],
              ["get", "render_height"],
              0,
              "#d8d2c4",
              12,
              "#b5ac9c",
              35,
              "#877f6f",
            ],
            "fill-extrusion-opacity": 0.85,
            "fill-extrusion-vertical-gradient": true,
          },
        },
        firstLabel
      );
    }
    if (map.getPitch() < 40) {
      map.easeTo({ pitch: 55, bearing: -18, duration: 1100 });
    }
  } else {
    map.setTerrain(null);
    if (map.getLayer(MAPBOX_BUILDINGS_LAYER_ID)) {
      map.removeLayer(MAPBOX_BUILDINGS_LAYER_ID);
    }
    if (map.getPitch() > 0.5) {
      map.easeTo({ pitch: 0, bearing: 0, duration: 900 });
    }
  }
}

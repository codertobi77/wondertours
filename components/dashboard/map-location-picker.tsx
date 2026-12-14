"use client";

import dynamic from "next/dynamic";
import "@mapbox/mapbox-gl-geocoder/dist/mapbox-gl-geocoder.css";
import {
  clampMapZoom,
  coordinateToSettingValue,
  DEFAULT_MAP_LATITUDE,
  DEFAULT_MAP_LONGITUDE,
  MAX_MAP_ZOOM,
  MIN_MAP_ZOOM,
  type LatLng,
} from "@/lib/map-location";

// Carte chargée uniquement côté client, dans un chunk séparé : ni le
// bundle initial du dashboard ni celui des pages publiques ne paient
// le coût de Mapbox GL JS tant que la carte n'est pas affichée.
const WonderMap = dynamic(
  () => import("@/components/map/wonder-map").then((m) => m.WonderMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-gray-50 text-sm text-gray-400">
        Chargement de la carte…
      </div>
    ),
  }
);

interface MapLocationPickerProps {
  latitude: number | null;
  longitude: number | null;
  zoom: number;
  disabled?: boolean;
  onChange: (location: LatLng & { zoom: number }) => void;
}

/**
 * Sélecteur de localisation du dashboard, adossé à la carte Mapbox
 * interactive partagée avec la page Contact : marqueur glissable,
 * clic pour placer, recherche d'adresse (géocodeur Mapbox), style
 * plan/satellite et mode 3D (relief + bâtiments). Les valeurs
 * remontent au formulaire via `onChange` et sont sauvegardées avec
 * les autres paramètres.
 */
export function MapLocationPicker({
  latitude,
  longitude,
  zoom,
  disabled = false,
  onChange,
}: MapLocationPickerProps) {
  const centerLat = latitude ?? DEFAULT_MAP_LATITUDE;
  const centerLng = longitude ?? DEFAULT_MAP_LONGITUDE;
  // Zoom transmis à la carte sans arrondi (évite les sauts pendant un
  // zoom à la molette ou au pincement) mais borné ; l'affichage est arrondi.
  const boundedZoom = Math.min(
    MAX_MAP_ZOOM,
    Math.max(MIN_MAP_ZOOM, Number.isFinite(zoom) ? zoom : MIN_MAP_ZOOM)
  );

  return (
    <div className="space-y-2">
      <div
        className={`relative h-80 w-full overflow-hidden rounded-lg border border-gray-300 ${
          disabled ? "pointer-events-none opacity-60" : ""
        }`}
      >
        <WonderMap
          mode="editor"
          latitude={centerLat}
          longitude={centerLng}
          zoom={boundedZoom}
          onLocationChange={onChange}
          className="h-full w-full"
        />
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-600">
        <span>
          Latitude :{" "}
          <strong className="font-medium text-gray-900">
            {coordinateToSettingValue(centerLat)}
          </strong>
        </span>
        <span>
          Longitude :{" "}
          <strong className="font-medium text-gray-900">
            {coordinateToSettingValue(centerLng)}
          </strong>
        </span>
        <span>
          Zoom :{" "}
          <strong className="font-medium text-gray-900">
            {clampMapZoom(boundedZoom)}
          </strong>
        </span>
      </div>
      <p className="text-xs text-gray-500">
        Glissez le marqueur, cliquez sur la carte pour le placer, ou
        recherchez une adresse. Mode 3D : relief et bâtiments en
        extrusion. Puis « Enregistrer les modifications » — la carte
        Mapbox de la page Contact affichera cette localisation.
      </p>
    </div>
  );
}

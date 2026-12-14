"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { MapPin, Minus, Plus } from "lucide-react";
import {
  buildGoogleMapsEmbedUrl,
  clampMapZoom,
  coordinateToSettingValue,
  isValidLatitude,
  isValidLongitude,
  latLngFromPixelOffset,
  MAX_MAP_ZOOM,
  MIN_MAP_ZOOM,
  type LatLng,
} from "@/lib/map-location";

interface MapLocationPickerProps {
  latitude: number | null;
  longitude: number | null;
  zoom: number;
  disabled?: boolean;
  onChange: (location: LatLng & { zoom: number }) => void;
}

/**
 * Sélecteur de localisation du dashboard.
 *
 * L'iframe Google Maps (cross-origin) ne peut pas recevoir de marqueur
 * déplaçable depuis la page hôte : l'iframe est donc toujours chargée
 * centrée sur les coordonnées courantes, et un marqueur superposé peut
 * être glissé par-dessus. Au relâchement, le décalage en pixels est
 * converti en nouvelles coordonnées (Web Mercator) et l'iframe est
 * rechargée centrée sur le nouveau point — l'admin vérifie ainsi
 * visuellement le résultat avant d'enregistrer.
 */
export function MapLocationPicker({
  latitude,
  longitude,
  zoom,
  disabled = false,
  onChange,
}: MapLocationPickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const [dragOffset, setDragOffset] = useState<{ dx: number; dy: number } | null>(
    null
  );

  const centerLat = isValidLatitude(latitude ?? NaN)
    ? (latitude as number)
    : null;
  const centerLng = isValidLongitude(longitude ?? NaN)
    ? (longitude as number)
    : null;
  const hasCenter = centerLat !== null && centerLng !== null;
  const currentZoom = clampMapZoom(zoom);

  const embedUrl = hasCenter
    ? buildGoogleMapsEmbedUrl(centerLat, centerLng, currentZoom)
    : null;

  /** Coordonnées affichées : celles du point sous le marqueur (glisser inclus). */
  const displayed: LatLng =
    hasCenter && dragOffset !== null
      ? latLngFromPixelOffset(
          { latitude: centerLat, longitude: centerLng },
          currentZoom,
          dragOffset.dx,
          dragOffset.dy
        )
      : {
          latitude: centerLat ?? 0,
          longitude: centerLng ?? 0,
        };

  function commit(location: LatLng) {
    if (!isValidLatitude(location.latitude) || !isValidLongitude(location.longitude)) {
      return;
    }
    onChange({ ...location, zoom: currentZoom });
  }

  function clampedOffset(clientX: number, clientY: number) {
    const start = dragStartRef.current;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!start || !rect) return { dx: 0, dy: 0 };
    const maxDx = rect.width / 2;
    const maxDy = rect.height / 2;
    return {
      dx: Math.min(maxDx, Math.max(-maxDx, clientX - start.x)),
      dy: Math.min(maxDy, Math.max(-maxDy, clientY - start.y)),
    };
  }

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    if (disabled || !hasCenter) return;
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    setDragOffset({ dx: 0, dy: 0 });
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!dragStartRef.current) return;
    setDragOffset(clampedOffset(e.clientX, e.clientY));
  }

  function handlePointerEnd(e: PointerEvent<HTMLDivElement>) {
    if (!hasCenter || dragStartRef.current === null) return;
    const offset = clampedOffset(e.clientX, e.clientY);
    dragStartRef.current = null;
    setDragOffset(null);
    if (offset.dx === 0 && offset.dy === 0) return;
    commit(
      latLngFromPixelOffset(
        { latitude: centerLat, longitude: centerLng },
        currentZoom,
        offset.dx,
        offset.dy
      )
    );
  }

  /** Déplacement au clavier : flèches = 12 px (60 px avec Maj), +/- = zoom. */
  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (disabled || !hasCenter) return;
    const step = e.shiftKey ? 60 : 12;
    const moves: Record<string, { dx: number; dy: number }> = {
      ArrowLeft: { dx: -step, dy: 0 },
      ArrowRight: { dx: step, dy: 0 },
      ArrowUp: { dx: 0, dy: -step },
      ArrowDown: { dx: 0, dy: step },
    };
    const move = moves[e.key];
    if (move) {
      e.preventDefault();
      commit(
        latLngFromPixelOffset(
          { latitude: centerLat, longitude: centerLng },
          currentZoom,
          move.dx,
          move.dy
        )
      );
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      changeZoom(1);
    } else if (e.key === "-" || e.key === "_") {
      e.preventDefault();
      changeZoom(-1);
    }
  }

  function changeZoom(delta: number) {
    if (!hasCenter || disabled) return;
    onChange({
      latitude: centerLat,
      longitude: centerLng,
      zoom: clampMapZoom(currentZoom + delta),
    });
  }

  const dragging = dragOffset !== null;

  return (
    <div className="space-y-2">
      <div
        ref={containerRef}
        className="relative h-72 w-full overflow-hidden rounded-lg border border-gray-300 select-none"
      >
        {embedUrl ? (
          <iframe
            key={embedUrl}
            src={embedUrl}
            title="Carte Google Maps — localisation de Wonder Tours and Services"
            className="h-full w-full"
            style={{ border: 0 }}
            allowFullScreen
            referrerPolicy="no-referrer-when-downgrade"
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-gray-50 px-6 text-center text-sm text-gray-500">
            Saisissez des coordonnées valides (latitude et longitude) pour
            afficher la carte.
          </div>
        )}

        {hasCenter && (
          <div
            role="application"
            aria-label={
              "Marqueur de localisation. Glissez-le sur la carte, ou déplacez-le au clavier avec les flèches. " +
              `Position actuelle : latitude ${coordinateToSettingValue(displayed.latitude)}, longitude ${coordinateToSettingValue(displayed.longitude)}.`
            }
            tabIndex={disabled ? -1 : 0}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            onKeyDown={handleKeyDown}
            className={`absolute inset-0 touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-inset ${
              disabled ? "cursor-not-allowed" : dragging ? "cursor-grabbing" : "cursor-grab"
            }`}
          >
            {/* Marqueur : sa pointe vise le centre de l'iframe au repos */}
            <div
              className="pointer-events-none absolute"
              style={{
                left: `calc(50% + ${dragOffset?.dx ?? 0}px)`,
                top: `calc(50% + ${dragOffset?.dy ?? 0}px)`,
                transform: "translate(-50%, -100%)",
              }}
            >
              <MapPin
                className={`h-10 w-10 drop-shadow-md ${
                  dragging ? "text-red-500" : "text-red-600"
                }`}
                fill="currentColor"
                stroke="#ffffff"
                strokeWidth={1}
              />
            </div>
          </div>
        )}

        {/* Zoom propre au sélecteur (le survol du marqueur recouvre celui de l'iframe) */}
        <div className="absolute right-3 top-3 z-10 flex flex-col overflow-hidden rounded-md border border-gray-300 bg-white shadow-sm">
          <button
            type="button"
            aria-label="Zoomer"
            disabled={disabled || !hasCenter || currentZoom >= MAX_MAP_ZOOM}
            onClick={() => changeZoom(1)}
            className="flex h-8 w-8 items-center justify-center text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Dézoomer"
            disabled={disabled || !hasCenter || currentZoom <= MIN_MAP_ZOOM}
            onClick={() => changeZoom(-1)}
            className="flex h-8 w-8 items-center justify-center border-t border-gray-300 text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Minus className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-600">
        <span>
          Latitude :{" "}
          <strong className="font-medium text-gray-900">
            {hasCenter ? coordinateToSettingValue(displayed.latitude) : "—"}
          </strong>
        </span>
        <span>
          Longitude :{" "}
          <strong className="font-medium text-gray-900">
            {hasCenter ? coordinateToSettingValue(displayed.longitude) : "—"}
          </strong>
        </span>
        <span>
          Zoom :{" "}
          <strong className="font-medium text-gray-900">{currentZoom}</strong>
        </span>
      </div>
      <p className="text-xs text-gray-500">
        Glissez le marqueur sur la carte (ou déplacez-le au clavier avec les
        flèches) : la carte se recentre sur le nouveau point. Zoom ± pour
        ajuster la précision, puis « Enregistrer les modifications » — la
        carte de la page Contact affichera cette localisation.
      </p>
    </div>
  );
}

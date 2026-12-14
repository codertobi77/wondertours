"use client";

import { useState, type FormEvent } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Save, Globe, Mail, Phone, MapPin, User } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { readApiError } from "@/components/dashboard/api-error";
import { ProgressBar } from "@/components/ui/progress-bar";
import { TranslateButton } from "@/components/dashboard/translate-button";
import { MapLocationPicker } from "@/components/dashboard/map-location-picker";
import {
  clampMapZoom,
  coordinateToSettingValue,
  DEFAULT_MAP_LATITUDE,
  DEFAULT_MAP_LONGITUDE,
  DEFAULT_MAP_ZOOM,
  MAP_LATITUDE_KEY,
  MAP_LONGITUDE_KEY,
  MAP_ZOOM_KEY,
  MAX_MAP_ZOOM,
  MIN_MAP_ZOOM,
  parseLatitude,
  parseLongitude,
} from "@/lib/map-location";

interface SettingField {
  key: string;
  label: string;
  icon?: LucideIcon;
  multiline?: boolean;
  /** Lignes du Textarea (multiligne uniquement) — défaut 3. */
  rows?: number;
  /** Attributs des champs numériques (coordonnées, zoom). */
  type?: string;
  step?: string;
  min?: string;
  max?: string;
}

/** Groupes affichés ; l'union des clés = celles envoyées au PUT groupé. */
const FIELD_GROUPS: { title: string; fields: SettingField[]; wide?: boolean }[] = [
  {
    title: "Informations du site",
    fields: [
      { key: "site_name", label: "Nom du site", icon: Globe },
      { key: "site_description", label: "Description", multiline: true },
      { key: "site_description_en", label: "Description — anglais", multiline: true },
    ],
  },
  {
    title: "Informations de contact",
    fields: [
      { key: "contact_email", label: "Email", icon: Mail },
      { key: "contact_phone", label: "Téléphone", icon: Phone },
      { key: "contact_address", label: "Adresse", icon: MapPin },
    ],
  },
  {
    title: "Localisation",
    wide: true,
    fields: [
      {
        key: MAP_LATITUDE_KEY,
        label: "Latitude",
        icon: MapPin,
        type: "number",
        step: "any",
        min: "-90",
        max: "90",
      },
      {
        key: MAP_LONGITUDE_KEY,
        label: "Longitude",
        icon: MapPin,
        type: "number",
        step: "any",
        min: "-180",
        max: "180",
      },
      {
        key: MAP_ZOOM_KEY,
        label: `Zoom de la carte (${MIN_MAP_ZOOM}–${MAX_MAP_ZOOM})`,
        icon: Globe,
        type: "number",
        step: "1",
        min: String(MIN_MAP_ZOOM),
        max: String(MAX_MAP_ZOOM),
      },
    ],
  },
  {
    title: "Réseaux sociaux",
    fields: [
      { key: "social_facebook", label: "Facebook" },
      { key: "social_instagram", label: "Instagram" },
      { key: "social_youtube", label: "YouTube" },
      { key: "whatsapp_number", label: "WhatsApp" },
    ],
  },
  {
    title: "Biographie du fondateur",
    fields: [
      {
        key: "founder_bio_fr",
        label: "Biographie — français",
        icon: User,
        multiline: true,
        rows: 6,
      },
      {
        key: "founder_bio_en",
        label: "Biographie — anglais",
        icon: User,
        multiline: true,
        rows: 6,
      },
    ],
  },
  {
    title: "SEO",
    fields: [{ key: "site_url", label: "URL du site", icon: Globe }],
  },
];

const ALL_KEYS = FIELD_GROUPS.flatMap((group) =>
  group.fields.map((field) => field.key)
);

export function SettingsForm({ initial }: { initial: Record<string, string> }) {
  // Localisation absente de la base (avant le premier enregistrement ou le
  // seed) : partir des coordonnées de la carte historique du site.
  const [values, setValues] = useState<Record<string, string>>(() => ({
    [MAP_LATITUDE_KEY]: coordinateToSettingValue(DEFAULT_MAP_LATITUDE),
    [MAP_LONGITUDE_KEY]: coordinateToSettingValue(DEFAULT_MAP_LONGITUDE),
    [MAP_ZOOM_KEY]: String(DEFAULT_MAP_ZOOM),
    ...initial,
  }));
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<
    { type: "success" | "error"; message: string } | null
  >(null);

  function update(key: string, value: string) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    // Coordonnées du marqueur : valides ou absentes, sinon on bloque l'envoi.
    if (
      values[MAP_LATITUDE_KEY] &&
      parseLatitude(values[MAP_LATITUDE_KEY]) === null
    ) {
      setFeedback({
        type: "error",
        message: "Latitude invalide : nombre entre -90 et 90 attendu.",
      });
      return;
    }
    if (
      values[MAP_LONGITUDE_KEY] &&
      parseLongitude(values[MAP_LONGITUDE_KEY]) === null
    ) {
      setFeedback({
        type: "error",
        message: "Longitude invalide : nombre entre -180 et 180 attendu.",
      });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const response = await fetch("/api/dashboard/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settings: ALL_KEYS.map((key) => {
            const value = values[key]?.trim();
            if (key === MAP_ZOOM_KEY && value) {
              return { key, value: String(clampMapZoom(value)) };
            }
            return { key, value: value ? value : null };
          }),
        }),
      });
      if (!response.ok) {
        setFeedback({ type: "error", message: await readApiError(response) });
        return;
      }
      setFeedback({ type: "success", message: "Paramètres enregistrés." });
    } catch {
      setFeedback({ type: "error", message: "Erreur réseau" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {FIELD_GROUPS.map((group) => (
          <Card key={group.title} className={group.wide ? "lg:col-span-2" : undefined}>
            <CardHeader>
              <CardTitle>{group.title}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {group.fields.map((field) => (
                <div key={field.key}>
                  <label
                    className="block text-sm font-medium text-gray-700 mb-1"
                    htmlFor={field.key}
                  >
                    {field.icon && <field.icon className="w-4 h-4 inline mr-1" />}
                    {field.label}
                  </label>
                  {field.multiline ? (
                    <Textarea
                      id={field.key}
                      rows={field.rows ?? 3}
                      value={values[field.key] ?? ""}
                      onChange={(e) => update(field.key, e.target.value)}
                    />
                  ) : (
                    <Input
                      id={field.key}
                      type={field.type}
                      step={field.step}
                      min={field.min}
                      max={field.max}
                      value={values[field.key] ?? ""}
                      onChange={(e) => update(field.key, e.target.value)}
                    />
                  )}
                </div>
              ))}
              {group.title === "Localisation" && (
                <MapLocationPicker
                  latitude={parseLatitude(values[MAP_LATITUDE_KEY])}
                  longitude={parseLongitude(values[MAP_LONGITUDE_KEY])}
                  zoom={Number(values[MAP_ZOOM_KEY]) || DEFAULT_MAP_ZOOM}
                  disabled={saving}
                  onChange={({ latitude, longitude, zoom }) => {
                    update(
                      MAP_LATITUDE_KEY,
                      coordinateToSettingValue(latitude)
                    );
                    update(
                      MAP_LONGITUDE_KEY,
                      coordinateToSettingValue(longitude)
                    );
                    update(MAP_ZOOM_KEY, String(Math.round(zoom * 100) / 100));
                  }}
                />
              )}
              {group.title === "Informations du site" && (
                <TranslateButton
                  fields={{ site_description: values.site_description ?? "" }}
                  onTranslated={(texts) =>
                    update("site_description_en", texts.site_description ?? "")
                  }
                />
              )}
              {group.title === "Biographie du fondateur" && (
                <TranslateButton
                  fields={{ founder_bio_fr: values.founder_bio_fr ?? "" }}
                  onTranslated={(texts) =>
                    update("founder_bio_en", texts.founder_bio_fr ?? "")
                  }
                />
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <ProgressBar active={saving} label="Enregistrement en cours…" />

      {feedback && (
        <p
          className={
            feedback.type === "success"
              ? "text-sm text-green-600"
              : "text-sm text-red-600"
          }
        >
          {feedback.message}
        </p>
      )}

      <div className="flex justify-end">
        <Button type="submit" disabled={saving}>
          <Save className="w-4 h-4 mr-2" />
          {saving ? "Enregistrement…" : "Enregistrer les modifications"}
        </Button>
      </div>
    </form>
  );
}

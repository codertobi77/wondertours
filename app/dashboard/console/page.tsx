"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Mail, Languages, Globe, Image as ImageIcon, Server, Cloud, Database, Save } from "lucide-react";
import { useApiData } from "@/lib/api-client";
import { ErrorBlock, LoadingBlock } from "@/components/dashboard/api-state";
import { readApiError } from "@/components/dashboard/api-error";

interface ConsoleData {
  generatedAt: string;
  resend: {
    configured: boolean;
    available: boolean;
    domainStatus: string | null;
    domains: { name: string; status: string }[] | null;
    estimatedEmailsThisMonth: number;
    freeMonthlyLimit: number;
    freeDailyLimit: number;
  };
  deepl: {
    configured: boolean;
    available: boolean;
    charactersUsed: number | null;
    characterLimit: number | null;
    percent: number | null;
  };
  domain: {
    available: boolean;
    name: string | null;
    status: string | null;
    expiresAt: string | null;
    daysLeft: number | null;
  };
  media: {
    remoteCount: number;
    remoteBytes: number;
    localCount: number;
    localBytes: number;
    totalCount: number;
  };
  lws: {
    diskTotalBytes: number | null;
    diskFreeBytes: number | null;
    renewalDate: string | null;
  };
  vercel: { connected: boolean; userEmail: string | null };
  aiven: { connected: boolean; plan: string | null; state: string | null; service: string | null };
}

function formatBytes(bytes: number | null): string {
  if (bytes === null) return "—";
  const units = ["o", "Ko", "Mo", "Go", "To"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(unit === 0 ? 0 : 1).replace(".", ",")} ${units[unit]}`;
}

function formatInt(n: number | null): string {
  return n === null ? "—" : n.toLocaleString("fr-FR");
}

function GaugeBar({ percent }: { percent: number | null }) {
  if (percent === null) return null;
  const clamped = Math.max(0, Math.min(100, percent));
  const color = clamped >= 90 ? "bg-red-500" : clamped >= 70 ? "bg-amber-500" : "bg-green-500";
  return (
    <div className="h-2.5 w-full bg-gray-200 rounded-full overflow-hidden">
      <div className={`h-full ${color}`} style={{ width: `${clamped}%` }} />
    </div>
  );
}

function StatusBadge({ status }: { status: string | null }) {
  const key = (status ?? "unknown").toLowerCase();
  const styles: Record<string, string> = {
    verified: "bg-green-100 text-green-800",
    active: "bg-green-100 text-green-800",
    running: "bg-green-100 text-green-800",
    pending: "bg-amber-100 text-amber-800",
    unknown: "bg-gray-100 text-gray-700",
  };
  const label = key === "verified" ? "vérifié" : key === "active" ? "actif" : key === "running" ? "en ligne" : key === "pending" ? "en attente" : status ?? "inconnu";
  return (
    <span className={`inline-block px-2 py-1 text-xs rounded-full ${styles[key] ?? "bg-red-100 text-red-800"}`}>
      {label}
    </span>
  );
}

export default function ConsolePage() {
  const [path, setPath] = useState("/api/dashboard/console");
  const { data, error, loading } = useApiData<ConsoleData>(path);
  const [renewalInput, setRenewalInput] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [nowTs] = useState(() => Date.now());

  async function saveRenewalDate() {
    setSaving(true);
    setSaveError(null);
    setSaved(false);
    try {
      const response = await fetch("/api/dashboard/settings", {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settings: [{ key: "lws_renewal_date", value: (renewalInput ?? data?.lws.renewalDate ?? "") || null }],
        }),
      });
      if (!response.ok) {
        setSaveError(await readApiError(response));
        return;
      }
      setSaved(true);
      setPath(`/api/dashboard/console?refresh=1&ts=${Date.now()}`);
    } catch {
      setSaveError("Erreur réseau");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <LoadingBlock variant="card" />;
  if (error) return <ErrorBlock message={error} />;
  if (!data) return <ErrorBlock message="Données de supervision indisponibles." />;

  const renewalDate = renewalInput ?? data.lws.renewalDate ?? "";
  const resendPct = Math.round((data.resend.estimatedEmailsThisMonth * 1000) / data.resend.freeMonthlyLimit) / 10;
  const diskPct =
    data.lws.diskTotalBytes && data.lws.diskFreeBytes !== null && data.lws.diskTotalBytes > 0
      ? Math.round(((data.lws.diskTotalBytes - data.lws.diskFreeBytes) * 1000) / data.lws.diskTotalBytes) / 10
      : null;
  const renewalDays = renewalDate
    ? Math.floor((new Date(renewalDate).getTime() - nowTs) / 86400000)
    : null;

  const cards = [
    {
      icon: Mail,
      title: "Resend — emails",
      body: (
        <>
          {!data.resend.configured ? (
            <p className="text-sm text-red-600">Clé API Resend absente : aucun email envoyé.</p>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">Domaine principal</span>
                <StatusBadge status={data.resend.available ? data.resend.domainStatus : null} />
              </div>
              {data.resend.available ? (
                <p className="text-xs text-gray-500">
                  {(data.resend.domains ?? []).map((d) => `${d.name} (${d.status})`).join(" · ")}
                </p>
              ) : (
                <p className="text-xs text-amber-700">Statut des domaines indisponible (API Resend injoignable).</p>
              )}
              {data.resend.domainStatus === "not_started" && (
                <p className="text-xs text-red-600">
                  Domaine non vérifié : les envois risquent d’être refusés par Resend. Finalisez la vérification DKIM/SPF.
                </p>
              )}
              <div>
                <div className="flex justify-between text-xs text-gray-500 mb-1">
                  <span>Estimation du mois (événements internes)</span>
                  <span>{formatInt(data.resend.estimatedEmailsThisMonth)} / {formatInt(data.resend.freeMonthlyLimit)} ({resendPct} %)</span>
                </div>
                <GaugeBar percent={resendPct} />
                <p className="text-xs text-gray-500 mt-1">Plafond Free : {data.resend.freeDailyLimit}/jour — au-delà, passer Pro (20 $/mo).</p>
              </div>
            </>
          )}
        </>
      ),
      link: { href: "https://resend.com/settings/usage", label: "Console Resend" },
    },
    {
      icon: Languages,
      title: "DeepL — traduction",
      body: !data.deepl.configured ? (
        <p className="text-sm text-red-600">Clé API DeepL absente : traductions désactivées (503).</p>
      ) : !data.deepl.available ? (
        <p className="text-sm text-amber-700">Compteur indisponible (API DeepL injoignable).</p>
      ) : (
        <div>
          <div className="flex justify-between text-xs text-gray-500 mb-1">
            <span>Caractères consommés</span>
            <span>{formatInt(data.deepl.charactersUsed)} / {formatInt(data.deepl.characterLimit)}{data.deepl.percent !== null ? ` (${data.deepl.percent} %)` : ""}</span>
          </div>
          <GaugeBar percent={data.deepl.percent} />
          <p className="text-xs text-gray-500 mt-1">Au-delà du quota gratuit : plan API payant (voir console DeepL).</p>
        </div>
      ),
      link: { href: "https://www.deepl.com/en/account/settings/api", label: "Console DeepL" },
    },
    {
      icon: Globe,
      title: "Nom de domaine",
      body: !data.domain.available ? (
        <p className="text-sm text-amber-700">Expiration indisponible (RDAP injoignable).</p>
      ) : (
        <>
          <div className="flex items-center justify-between">
            <span className="font-medium text-gray-900">{data.domain.name}</span>
            <StatusBadge status={data.domain.status} />
          </div>
          <p className="text-sm text-gray-600">
            Expire le {data.domain.expiresAt ? new Date(data.domain.expiresAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "—"}
            {data.domain.daysLeft !== null && (
              <span className={data.domain.daysLeft < 30 ? "text-red-600 font-medium" : data.domain.daysLeft < 90 ? "text-amber-700 font-medium" : "text-gray-500"}>
                {" "}(J-{data.domain.daysLeft})
              </span>
            )}
          </p>
          <p className="text-xs text-gray-500">Source : RDAP public (Verisign). Renouvellement chez le registrar.</p>
        </>
      ),
      link: null,
    },
    {
      icon: ImageIcon,
      title: "Médiathèque (imgBB / local)",
      body: (
        <>
          <p className="text-sm text-gray-600">
            Distantes (imgBB) : <strong>{data.media.remoteCount}</strong> · {formatBytes(data.media.remoteBytes)}
          </p>
          <p className="text-sm text-gray-600">
            Locales (LWS) : <strong>{data.media.localCount}</strong> · {formatBytes(data.media.localBytes)}
          </p>
          <p className="text-xs text-gray-500">imgBB n’expose pas de quota : volume suivi = uploads du site. Bascule local possible en retirant la clé imgBB.</p>
        </>
      ),
      link: { href: "https://imgbb.com/", label: "Compte imgBB" },
    },
    {
      icon: Server,
      title: "LWS — hébergement API",
      body: (
        <>
          {diskPct !== null && (
            <div>
              <div className="flex justify-between text-xs text-gray-500 mb-1">
                <span>Disque serveur utilisé</span>
                <span>{diskPct} % ({formatBytes(data.lws.diskFreeBytes)} libres)</span>
              </div>
              <GaugeBar percent={diskPct} />
            </div>
          )}
          <div>
            <label className="block text-xs text-gray-500 mb-1">Date de renouvellement (formule Perso)</label>
            <div className="flex items-end gap-2">
              <input
                type="date"
                value={renewalDate}
                onChange={(e) => { setRenewalInput(e.target.value); setSaved(false); }}
                className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <Button type="button" size="sm" disabled={saving} onClick={() => void saveRenewalDate()}>
                <Save className="w-4 h-4 mr-1" />
                {saving ? "Enregistrement…" : "Enregistrer"}
              </Button>
            </div>
            {saved && <p className="text-xs text-green-600 mt-1">Date enregistrée.</p>}
            {saveError && <p className="text-xs text-red-600 mt-1">{saveError}</p>}
            {renewalDays !== null && (
              <p className={`text-xs mt-1 ${renewalDays < 30 ? "text-red-600 font-medium" : renewalDays < 90 ? "text-amber-700" : "text-gray-500"}`}>
                Échéance dans {renewalDays} jour{renewalDays > 1 ? "s" : ""}
              </p>
            )}
          </div>
        </>
      ),
      link: { href: "https://www.lws.fr/", label: "Espace client LWS" },
    },
    {
      icon: Cloud,
      title: "Vercel — frontend",
      body: data.vercel.connected ? (
        <p className="text-sm text-gray-600">
          Token configuré ({data.vercel.userEmail}). La bande passante détaillée se consulte dans la console Vercel (Usage).
        </p>
      ) : (
        <p className="text-sm text-gray-600">
          Non connecté : ajoutez un secret <code>VERCEL_TOKEN</code> pour activer le contrôle. Seuils Hobby : 100 Go/mo, 1 M de requêtes CDN.
        </p>
      ),
      link: { href: "https://vercel.com/dashboard", label: "Console Vercel" },
    },
    {
      icon: Database,
      title: "Aiven — PostgreSQL",
      body: data.aiven.connected ? (
        <>
          <div className="flex items-center justify-between">
            <span className="text-sm text-gray-600">Service {data.aiven.service ?? "—"}</span>
            <StatusBadge status={data.aiven.state} />
          </div>
          <p className="text-sm text-gray-600">Plan : <strong>{data.aiven.plan ?? "—"}</strong></p>
          <p className="text-xs text-gray-500">Détail stockage/connexions : console Aiven (facturation du service).</p>
        </>
      ) : (
        <p className="text-sm text-gray-600">
          Non connecté : ajoutez les secrets <code>AIVEN_TOKEN</code>, <code>AIVEN_PROJECT</code>, <code>AIVEN_SERVICE</code> pour afficher plan et état en direct.
        </p>
      ),
      link: { href: "https://console.aiven.io/", label: "Console Aiven" },
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Console</h1>
        <p className="text-gray-600 mt-1">
          Supervision des services et seuils (données rafraîchies au plus toutes les 10 minutes).
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {cards.map((card) => (
          <Card key={card.title}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-base font-medium text-gray-900 flex items-center gap-2">
                <card.icon className="w-5 h-5 text-gray-400" />
                {card.title}
              </CardTitle>
              {card.link && (
                <a href={card.link.href} target="_blank" rel="noopener noreferrer" className="text-xs text-amber-700 hover:text-amber-800 underline">
                  {card.link.label}
                </a>
              )}
            </CardHeader>
            <CardContent className="space-y-3">{card.body}</CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

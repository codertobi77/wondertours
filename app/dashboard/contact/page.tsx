"use client";

import { Fragment, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Mail } from "lucide-react";
import { matchesQuery, useApiDataAll } from "@/lib/api-client";
import { ContactRowActions } from "@/components/dashboard/row-actions";
import { SearchInput } from "@/components/dashboard/search-input";
import { ErrorBlock, LoadingBlock } from "@/components/dashboard/api-state";
import { readApiError } from "@/components/dashboard/api-error";
import { formatDate } from "@/lib/format";
import type { ApiContactRequest } from "@/lib/api-types";

const STATUS_LABELS: Record<string, string> = {
  new: "Nouvelle",
  in_progress: "En cours",
  answered: "Répondue",
  closed: "Clôturée",
};

export default function ContactPage() {
  const { data, error, loading, reload } = useApiDataAll<ApiContactRequest>(
    "/api/dashboard/contact-requests"
  );
  const [q, setQ] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [replySubject, setReplySubject] = useState("");
  const [replyText, setReplyText] = useState("");
  const [replyBusy, setReplyBusy] = useState(false);
  const [translateToEn, setTranslateToEn] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  function toggleDetail(request: ApiContactRequest) {
    if (expandedId === request.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(request.id);
    setReplyText("");
    setReplyError(null);
    setTranslateToEn(false);
    setReplySubject(
      request.subject ? `Re: ${request.subject}` : "Re: Votre demande de contact"
    );
  }

  async function sendReply(request: ApiContactRequest) {
    setReplyBusy(true);
    setReplyError(null);
    try {
      const response = await fetch(
        `/api/dashboard/contact-requests/${request.id}/reply`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subject: replySubject.trim() || undefined,
            message: replyText.trim(),
            translateToEn: translateToEn || undefined,
          }),
        }
      );
      if (!response.ok) {
        setReplyError(await readApiError(response));
        return;
      }
      setReplyText("");
      reload();
    } catch {
      setReplyError("Erreur réseau");
    } finally {
      setReplyBusy(false);
    }
  }

  const requests = (data?.items ?? []).filter((request) =>
    matchesQuery(q, request.name, request.email, request.subject ?? "")
  );
  const total = data?.total ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Demandes de contact</h1>
        <p className="text-gray-600 mt-1">
          {total} demande{total > 1 ? "s" : ""}
        </p>
      </div>

      {loading && <LoadingBlock variant="table" />}
      {error && <ErrorBlock message={error} />}

      {!loading && !error && (
        <>
          {/* Recherche : filtre local sur la liste chargée. */}
          <Card>
            <CardContent className="p-4">
              <SearchInput
                placeholder="Rechercher une demande (nom, email, sujet)…"
                value={q}
                onChange={setQ}
              />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Contact
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Sujet
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Type
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Reçue le
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Statut
                    </th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {requests.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-6 py-8 text-center text-gray-500">
                        Aucune demande de contact.
                      </td>
                    </tr>
                  )}
                  {requests.map((request) => (
                    <Fragment key={request.id}>
                    <tr className="hover:bg-gray-50">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <Mail className="w-4 h-4 text-gray-400" />
                          <div>
                            <p className="font-medium text-gray-900">{request.name}</p>
                            <p className="text-sm text-gray-500">{request.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-gray-600">{request.subject}</td>
                      <td className="px-6 py-4 text-gray-600 capitalize">
                        {request.requestType}
                      </td>
                      <td className="px-6 py-4 text-gray-600">
                        {formatDate(request.createdAt)}
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className={`inline-block px-2 py-1 text-xs rounded-full ${
                            request.status === "new"
                              ? "bg-blue-100 text-blue-800"
                              : request.status === "in_progress"
                                ? "bg-yellow-100 text-yellow-800"
                                : request.status === "answered"
                                  ? "bg-green-100 text-green-800"
                                  : "bg-gray-100 text-gray-800"
                          }`}
                        >
                          {STATUS_LABELS[request.status] ?? request.status}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            className="text-xs text-amber-700 hover:text-amber-800 underline"
                            onClick={() => toggleDetail(request)}
                          >
                            {expandedId === request.id ? "Masquer" : "Détail"}
                          </button>
                          <ContactRowActions id={request.id} onChanged={reload} />
                        </div>
                      </td>
                    </tr>
                    {expandedId === request.id && (
                      <tr className="bg-amber-50/50">
                        <td colSpan={6} className="px-6 py-4 text-sm text-gray-700">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            <p><strong>Téléphone :</strong> {request.phone ?? "—"}</p>
                            <p><strong>Date de voyage :</strong> {request.travelDate ? formatDate(request.travelDate) : "—"}</p>
                            <p><strong>Voyageurs :</strong> {request.travelers ?? "—"}</p>
                            <p className="md:col-span-2 whitespace-pre-wrap"><strong>Message :</strong> {request.message}</p>
                          </div>
                          <div className="mt-4 border-t border-gray-200 pt-4 space-y-3">
                            <p className="font-medium">Répondre par email</p>
                            <input
                              type="text"
                              value={replySubject}
                              onChange={(e) => setReplySubject(e.target.value)}
                              placeholder="Objet"
                              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                            <textarea
                              value={replyText}
                              onChange={(e) => setReplyText(e.target.value)}
                              rows={5}
                              placeholder="Votre réponse au visiteur…"
                              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                            <label className="flex items-center gap-2 text-sm text-gray-700">
                              <input
                                type="checkbox"
                                checked={translateToEn}
                                onChange={(e) => setTranslateToEn(e.target.checked)}
                                className="rounded"
                              />
                              Traduire en anglais avant l’envoi (DeepL)
                            </label>
                            <div className="flex flex-wrap items-center gap-3">
                              <button
                                type="button"
                                disabled={replyBusy || replyText.trim().length < 10}
                                onClick={() => void sendReply(request)}
                                className="bg-amber-600 text-white text-sm font-medium px-4 py-2 rounded-lg hover:bg-amber-700 disabled:opacity-50"
                              >
                                {replyBusy ? "Envoi…" : "Envoyer la réponse"}
                              </button>
                              {replyError && (
                                <span className="text-sm text-red-600">{replyError}</span>
                              )}
                            </div>
                            <p className="text-xs text-gray-500">
                              L’email est envoyé au visiteur depuis
                              contact@wondertoursandservices.com ; la demande passera
                              en « Répondue » après un envoi réussi.
                            </p>
                          </div>
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

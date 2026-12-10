<?php

declare(strict_types=1);

namespace WT\Handlers;

use WT\Auth;
use WT\External;
use WT\Db;
use WT\Http;
use WT\MailTemplates;
use WT\Router;
use WT\Serial;
use WT\Support;
use WT\Validator;

/**
 * Demandes de contact dashboard — port des routes
 * app/api/dashboard/contact-requests : GET liste (filtres status,
 * requestType, q) et PATCH /{id}/status.
 */
final class ContactRequestsApi
{
    private const STATUSES = ['new', 'in_progress', 'answered', 'closed'];
    private const REQUEST_TYPES = ['circuit', 'stay', 'hotel', 'info', 'other'];

    public static function registerRoutes(): void
    {
        Router::get('/api/dashboard/contact-requests', [self::class, 'list']);
        Router::patch('/api/dashboard/contact-requests/{id}/status', [self::class, 'updateStatus']);
        Router::post('/api/dashboard/contact-requests/{id}/reply', [self::class, 'reply']);
        Router::delete('/api/dashboard/contact-requests/{id}', [self::class, 'delete']);
    }

    /** GET — tout rôle authentifié ; q sur nom/email/sujet. */
    public static function list(): never
    {
        Auth::requireSession();

        $v = Validator::query();
        $page = $v->page();
        $pageSize = $v->pageSize();
        $q = $v->q();
        $status = $v->queryEnum('status', self::STATUSES);
        $requestType = $v->queryEnum('requestType', self::REQUEST_TYPES);
        $v->fail();

        $where = [];
        $params = [];
        if ($status !== null) {
            $where[] = 't.status = ?';
            $params[] = $status;
        }
        if ($requestType !== null) {
            $where[] = 't.request_type = ?';
            $params[] = $requestType;
        }
        if ($q !== null) {
            $where[] = '(t.name LIKE ? OR t.email LIKE ? OR t.subject LIKE ?)';
            $params[] = '%' . $q . '%';
            $params[] = '%' . $q . '%';
            $params[] = '%' . $q . '%';
        }
        $whereSql = $where === [] ? '' : ' WHERE ' . implode(' AND ', $where);

        $rows = Db::all(
            'SELECT t.* FROM contact_requests t' . $whereSql
            . ' ORDER BY t.created_at DESC'
            . ' LIMIT ' . $pageSize . ' OFFSET ' . (($page - 1) * $pageSize),
            $params
        );
        $total = (int) Db::val('SELECT COUNT(*) FROM contact_requests t' . $whereSql, $params);
        Http::ok(Serial::list(
            array_map(static fn (array $row): array => Serial::contactRequest($row), $rows),
            $total,
            $page,
            $pageSize
        ));
    }

    /** PATCH /{id}/status — admin+éditeur ; 404 « Demande introuvable ». */
    public static function updateStatus(string $id): never
    {
        Auth::requireSession(['admin', 'editor']);

        if (!Support::isUuid($id)) {
            Http::notFound('Demande introuvable');
        }
        $v = Validator::body();
        $v->reqEnum('status', self::STATUSES);
        $v->fail();
        $status = $v->d()['status'];

        $existing = Db::one('SELECT id FROM contact_requests WHERE id = ?', [$id]);
        if ($existing === null) {
            Http::notFound('Demande introuvable');
        }

        Db::run('UPDATE contact_requests SET status = ?, updated_at = ? WHERE id = ?', [$status, Support::now(), $id]);
        $updated = Db::one('SELECT * FROM contact_requests WHERE id = ?', [$id]);
        if ($updated === null) {
            Http::notFound(); // P2025 : disparue entre la lecture et l'écriture
        }
        Http::ok(Serial::contactRequest($updated));
    }

    /**
     * POST /{id}/reply — réponse par email au visiteur depuis le dashboard
     * (admin+éditeur). Envoi Resend explicite (pas best effort) : 503 si le
     * service n'est pas configuré, 502 si l'envoi échoue ; le statut passe à
     * « answered » uniquement après un envoi réussi.
     */
    public static function reply(string $id): never
    {
        Auth::requireSession(['admin', 'editor']);

        if (!Support::isUuid($id)) {
            Http::notFound('Demande introuvable');
        }
        $v = Validator::body();
        $v->str('message', 10, 5000);
        $v->optStr('subject', 255);
        $v->optBool('translateToEn');
        $v->fail();
        $data = $v->d();

        $request = Db::one('SELECT * FROM contact_requests WHERE id = ?', [$id]);
        if ($request === null) {
            Http::notFound('Demande introuvable');
        }

        $subject = isset($data['subject']) && is_string($data['subject']) && trim($data['subject']) !== ''
            ? trim($data['subject'])
            : 'Re: ' . ((string) ($request['subject'] ?? '') !== '' ? (string) $request['subject'] : 'Votre demande de contact');
        if (stripos($subject, 'Re:') !== 0 && stripos($subject, 'Re :') !== 0) {
            $subject = 'Re: ' . $subject;
        }

        // Traduction DeepL optionnelle (case du dashboard) : objet + corps
        // FR → EN, gabarit anglais. Échec DeepL = repli FR (jamais bloquant).
        $locale = 'fr';
        $message = (string) $data['message'];
        if (!empty($data['translateToEn']) && External::isDeeplConfigured()) {
            try {
                $translated = External::translateTexts([$subject, $message], 'en-US', 'fr');
                $subject = $translated[0];
                $message = $translated[1];
                $locale = 'en';
            } catch (\RuntimeException) {
                // DeepL indisponible : réponse envoyée en français.
            }
        }

        $email = MailTemplates::contactReplyEmail([
            'name' => (string) $request['name'],
            'subject' => $subject,
            'message' => $message,
            'locale' => $locale,
        ]);
        $teamEmails = External::getTeamEmails();
        $result = External::sendEmail([
            'to' => (string) $request['email'],
            'subject' => $email['subject'],
            'html' => $email['html'],
            'replyTo' => $teamEmails[0] ?? External::getMailFrom(),
        ]);
        if (!empty($result['skipped'])) {
            Http::serviceUnavailable("Service d'email non configuré (RESEND_API_KEY manquante)");
        }
        if (empty($result['sent'])) {
            Http::json(['error' => "Échec de l'envoi de l'email"], 502);
        }

        Db::run("UPDATE contact_requests SET status = 'answered', updated_at = ? WHERE id = ?", [Support::now(), $id]);
        $updated = Db::one('SELECT * FROM contact_requests WHERE id = ?', [$id]);
        Http::ok(Serial::contactRequest($updated));
    }

    /** DELETE /{id} — admin uniquement ; 404 « Demande introuvable ». */
    public static function delete(string $id): never
    {
        Auth::requireSession(['admin']);

        if (!Support::isUuid($id)) {
            Http::notFound('Demande introuvable');
        }
        $existing = Db::one('SELECT id FROM contact_requests WHERE id = ?', [$id]);
        if ($existing === null) {
            Http::notFound('Demande introuvable');
        }
        Db::run('DELETE FROM contact_requests WHERE id = ?', [$id]);
        Http::ok(['message' => 'Demande supprimée', 'id' => $id]);
    }
}

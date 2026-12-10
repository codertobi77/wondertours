<?php

declare(strict_types=1);

namespace WT\Handlers;

use WT\Auth;
use WT\Db;
use WT\Env;
use WT\External;
use WT\Http;
use WT\Router;
use WT\Support;

/**
 * Console de supervision (admin uniquement) — agrège, avec cache fichier de
 * 10 minutes, les indicateurs de seuils fournisseurs quand ils sont
 * interrogeables par API avec les clés déjà configurées :
 *   - DeepL : compteur de caractères (endpoint usage officiel) ;
 *   - Resend : statut de vérification des domaines (GET /domains) +
 *     estimation interne des volumes d'emails (événements en base) ;
 *   - Domaine : date d'expiration via RDAP public (Verisign) ;
 *   - imgBB / stockage local : comptage interne de la médiathèque ;
 *   - LWS : espace disque du serveur + date de renouvellement (paramètre) ;
 *   - Vercel / Aiven : connectés seulement si un token est configuré
 *     (vercel_token / aiven_token + projet/service), sinon lien console.
 * Chaque bloc dégrade proprement ({available: false, ...}) sans jamais
 * faire échouer la page entière.
 */
final class ConsoleApi
{
    private const CACHE_TTL_SECONDS = 600;
    private const CACHE_FILE = 'wt_console_cache.json';

    public static function registerRoutes(): void
    {
        Router::get('/api/dashboard/console', [self::class, 'show']);
    }

    public static function show(): never
    {
        Auth::requireSession(['admin']);

        if (($_GET['refresh'] ?? '') !== '1') {
            $cached = self::readCache();
            if ($cached !== null) {
                Http::ok($cached);
            }
        }

        $payload = [
            'generatedAt' => Support::now(),
            'resend' => self::resendBlock(),
            'deepl' => self::deeplBlock(),
            'domain' => self::domainBlock(),
            'media' => self::mediaBlock(),
            'lws' => self::lwsBlock(),
            'vercel' => self::vercelBlock(),
            'aiven' => self::aivenBlock(),
        ];

        self::writeCache($payload);
        Http::ok($payload);
    }

    // ─────────────────────────────── Cache fichier ───────────────────────────────

    private static function cachePath(): string
    {
        return sys_get_temp_dir() . '/' . self::CACHE_FILE;
    }

    private static function readCache(): ?array
    {
        $path = self::cachePath();
        if (!is_file($path) || time() - (int) filemtime($path) >= self::CACHE_TTL_SECONDS) {
            return null;
        }
        $raw = @file_get_contents($path);
        $data = $raw !== false ? json_decode($raw, true) : null;
        return is_array($data) ? $data : null;
    }

    private static function writeCache(array $payload): void
    {
        @file_put_contents(self::cachePath(), json_encode($payload), LOCK_EX);
    }

    // ─────────────────────────────── HTTP helper ───────────────────────────────

    /** GET JSON distant, timeout court ; null sur tout échec. */
    private static function getJson(string $url, array $headers = [], int $timeout = 6): ?array
    {
        $curl = curl_init();
        curl_setopt_array($curl, [
            CURLOPT_URL => $url,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => $timeout,
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_HTTPHEADER => $headers,
        ]);
        $raw = curl_exec($curl);
        $status = (int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
        curl_close($curl);
        if (!is_string($raw) || $status < 200 || $status >= 300) {
            return null;
        }
        $decoded = json_decode($raw, true);
        return is_array($decoded) ? $decoded : null;
    }

    // ─────────────────────────────── Resend ───────────────────────────────

    private static function resendBlock(): array
    {
        $configured = Env::has('resend_api_key');
        $block = [
            'configured' => $configured,
            'available' => false,
            'domainStatus' => null,
            'domains' => null,
            'estimatedEmailsThisMonth' => self::estimatedEmailsThisMonth(),
            'freeMonthlyLimit' => 3000,
            'freeDailyLimit' => 100,
        ];
        if (!$configured) {
            return $block;
        }
        $data = self::getJson('https://api.resend.com/domains', [
            'Authorization: Bearer ' . Env::require('resend_api_key'),
        ]);
        if ($data === null || !isset($data['data']) || !is_array($data['data'])) {
            return $block;
        }
        $appHost = parse_url((string) (Env::get('app_url') ?? ''), PHP_URL_HOST);
        $domains = [];
        $mainStatus = null;
        foreach ($data['data'] as $domain) {
            if (!is_array($domain)) {
                continue;
            }
            $entry = [
                'name' => (string) ($domain['name'] ?? ''),
                'status' => (string) ($domain['status'] ?? 'unknown'),
            ];
            $domains[] = $entry;
            if ($appHost !== null && strtolower($entry['name']) === strtolower((string) $appHost)) {
                $mainStatus = $entry['status'];
            }
        }
        $block['available'] = true;
        $block['domains'] = $domains;
        $block['domainStatus'] = $mainStatus ?? ($domains[0]['status'] ?? null);
        return $block;
    }

    /** Estimation interne des emails du mois (événements en base × envois/code). */
    private static function estimatedEmailsThisMonth(): int
    {
        $startOfMonth = (new \DateTimeImmutable('now', new \DateTimeZone('UTC')))->format('Y-m-01 00:00:00');
        $count = static fn (string $table): int => (int) Db::val(
            "SELECT COUNT(*) FROM $table WHERE created_at >= ?",
            [$startOfMonth]
        );
        // 2 emails par réservation (client + équipe) et par demande de contact
        // (accusé + notification), 1 par témoignage (équipe) et par compte créé.
        return $count('bookings') * 2
            + $count('contact_requests') * 2
            + $count('testimonials')
            + $count('users');
    }

    // ─────────────────────────────── DeepL ───────────────────────────────

    private static function deeplBlock(): array
    {
        $configured = External::isDeeplConfigured();
        $block = [
            'configured' => $configured,
            'available' => false,
            'charactersUsed' => null,
            'characterLimit' => null,
            'percent' => null,
        ];
        if (!$configured) {
            return $block;
        }
        $host = str_ends_with(Env::require('deepl_api_key'), ':fx')
            ? 'https://api-free.deepl.com'
            : 'https://api.deepl.com';
        $data = self::getJson($host . '/v2/usage', [
            'Authorization: DeepL-Auth-Key ' . Env::require('deepl_api_key'),
        ]);
        if ($data === null || !isset($data['character_count'], $data['character_limit'])) {
            return $block;
        }
        $used = (int) $data['character_count'];
        $limit = (int) $data['character_limit'];
        $block['available'] = true;
        $block['charactersUsed'] = $used;
        $block['characterLimit'] = $limit;
        $block['percent'] = $limit > 0 ? round($used * 1000 / $limit) / 10 : null;
        return $block;
    }

    // ─────────────────────────────── Domaine (RDAP) ───────────────────────────────

    private static function domainBlock(): array
    {
        $block = ['available' => false, 'name' => null, 'status' => null, 'expiresAt' => null, 'daysLeft' => null];
        $host = parse_url((string) (Env::get('app_url') ?? ''), PHP_URL_HOST);
        if (!is_string($host) || $host === '') {
            return $block;
        }
        $block['name'] = $host;
        $data = self::getJson('https://rdap.verisign.com/com/v1/domain/' . rawurlencode($host));
        if ($data === null) {
            return $block;
        }
        $expiresAt = null;
        foreach (($data['events'] ?? []) as $event) {
            if (is_array($event) && ($event['eventAction'] ?? '') === 'expiration') {
                $expiresAt = (string) ($event['eventDate'] ?? '');
            }
        }
        $block['available'] = true;
        $block['status'] = $data['status'][0] ?? null;
        $block['expiresAt'] = $expiresAt;
        if ($expiresAt !== null && $expiresAt !== '') {
            $diff = (new \DateTimeImmutable($expiresAt))->getTimestamp() - time();
            $block['daysLeft'] = (int) floor($diff / 86400);
        }
        return $block;
    }

    // ─────────────────────────────── Médias (imgBB / local) ───────────────────────────────

    private static function mediaBlock(): array
    {
        $remoteCount = 0;
        $remoteBytes = 0;
        $localCount = 0;
        $localBytes = 0;
        $all = Db::all('SELECT storage_path, size FROM media_library');
        foreach ($all as $row) {
            $isRemote = is_string($row['storage_path'] ?? null) && str_starts_with((string) $row['storage_path'], 'http');
            $bytes = (int) ($row['size'] ?? 0);
            if ($isRemote) {
                $remoteCount++;
                $remoteBytes += $bytes;
            } else {
                $localCount++;
                $localBytes += $bytes;
            }
        }
        return [
            'remoteCount' => $remoteCount,
            'remoteBytes' => $remoteBytes,
            'localCount' => $localCount,
            'localBytes' => $localBytes,
            'totalCount' => $remoteCount + $localCount,
        ];
    }

    // ─────────────────────────────── LWS (disque + renouvellement) ───────────────────────────────

    private static function lwsBlock(): array
    {
        $dir = Env::get('uploads_dir');
        $probeDir = ($dir !== null && $dir !== '' && is_dir($dir)) ? $dir : sys_get_temp_dir();
        $total = @disk_total_space($probeDir);
        $free = @disk_free_space($probeDir);
        $renewal = Db::one("SELECT value FROM settings WHERE \"key\" = 'lws_renewal_date'");
        return [
            'diskTotalBytes' => $total !== false ? (int) $total : null,
            'diskFreeBytes' => $free !== false ? (int) $free : null,
            'renewalDate' => $renewal['value'] ?? null,
        ];
    }

    // ─────────────────────────────── Vercel (optionnel, token) ───────────────────────────────

    private static function vercelBlock(): array
    {
        $block = ['connected' => false, 'userEmail' => null];
        if (!Env::has('vercel_token')) {
            return $block;
        }
        $data = self::getJson('https://api.vercel.com/v2/user', [
            'Authorization: Bearer ' . Env::require('vercel_token'),
        ]);
        if ($data !== null && isset($data['user']['email'])) {
            $block['connected'] = true;
            $block['userEmail'] = (string) $data['user']['email'];
        }
        return $block;
    }

    // ─────────────────────────────── Aiven (optionnel, token + projet/service) ───────────────────────────────

    private static function aivenBlock(): array
    {
        $block = ['connected' => false, 'plan' => null, 'state' => null, 'service' => null];
        if (!Env::has('aiven_token') || !Env::has('aiven_project') || !Env::has('aiven_service')) {
            return $block;
        }
        $url = 'https://api.aiven.io/v1/project/' . rawurlencode(Env::require('aiven_project'))
            . '/service/' . rawurlencode(Env::require('aiven_service'));
        $data = self::getJson($url, [
            'Authorization: aivenv1 ' . Env::require('aiven_token'),
        ]);
        $service = $data['service'] ?? null;
        if (is_array($service)) {
            $block['connected'] = true;
            $block['plan'] = $service['plan'] ?? null;
            $block['state'] = $service['state'] ?? null;
            $block['service'] = $service['service_type'] ?? null;
        }
        return $block;
    }
}

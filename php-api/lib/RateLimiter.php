<?php

declare(strict_types=1);

namespace WT;

/**
 * Rate limiting simple par adresse IP + endpoint, sans dépendance externe.
 *
 * Stocke les horodatages des tentatives dans un fichier JSON par clé
 * (ip:endpoint) dans le répertoire temporaire du système.
 * Fenêtre glissante : max N requêtes par fenêtre de T secondes.
 *
 * Usage :
 *   $rl = new RateLimiter('login', 10, 900); // 10 requêtes / 15 min
 *   if (!$rl->check($ip)) { Http::tooManyRequests(...); }
 *
 * Ne lève jamais d'exception bloquante : en cas d'erreur de lecture/écriture
 * du fichier, le passage est autorisé (dégradation gracieuse, jamais de blocage
 * légitime).
 */
final class RateLimiter
{
    private string $endpoint;
    private int $max;
    private int $windowSeconds;
    private string $dir;

    public function __construct(string $endpoint, int $max = 10, int $windowSeconds = 900)
    {
        $this->endpoint = $endpoint;
        $this->max = $max;
        $this->windowSeconds = $windowSeconds;
        $this->dir = sys_get_temp_dir() . '/wt_ratelimit';
        if (!is_dir($this->dir) && !@mkdir($this->dir, 0700, true) && !is_dir($this->dir)) {
            $this->dir = ''; // désactivé si le répertoire n'est pas utilisable
        }
    }

    private function filePath(string $ip): string
    {
        return $this->dir . '/' . $this->endpoint . '_' . preg_replace('/[^a-zA-Z0-9]/', '_', $ip) . '.json';
    }

    /**
     * Retourne true si la requête est autorisée (sous le seuil), false sinon.
     * Lecture-modification-écriture sous verrou exclusif (LOCK_EX) pour
     * éviter les courses entre requêtes parallèles ; dégradation gracieuse
     * (passage autorisé) uniquement si le fichier est inutilisable.
     */
    public function check(string $key): bool
    {
        if ($this->dir === '') {
            return true;
        }
        $path = $this->filePath($key);
        $fp = @fopen($path, 'c+');
        if ($fp === false) {
            return true;
        }
        if (!@flock($fp, LOCK_EX)) {
            fclose($fp);
            return true;
        }
        $now = time();
        $attempts = [];
        $raw = stream_get_contents($fp);
        $decoded = $raw !== false && $raw !== '' ? json_decode($raw, true) : null;
        if (is_array($decoded)) {
            foreach ($decoded as $ts) {
                if (is_numeric($ts) && $now - (float) $ts < $this->windowSeconds) {
                    $attempts[] = (float) $ts;
                }
            }
        }
        if (count($attempts) >= $this->max) {
            flock($fp, LOCK_UN);
            fclose($fp);
            return false;
        }
        $attempts[] = $now;
        rewind($fp);
        ftruncate($fp, 0);
        fwrite($fp, json_encode($attempts));
        fflush($fp);
        flock($fp, LOCK_UN);
        fclose($fp);
        @chmod($path, 0600);
        return true;
    }
}

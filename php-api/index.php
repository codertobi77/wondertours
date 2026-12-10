<?php

declare(strict_types=1);

/**
 * Front controller de l'API PHP — unique point d'entrée :
 *   - production : Apache route /api/* ici (cf. .htaccess, Phase D) ;
 *   - développement : `php -S 127.0.0.1:8099 router-dev.php`.
 *
 * Toutes les réponses sont JSON, contrat identique à la stack Next.js
 * (docs/api.md) : 409/400 sur contraintes PG, 500 générique sinon.
 */

spl_autoload_register(static function (string $class): void {
    $file = null;
    if (str_starts_with($class, 'WT\\Handlers\\')) {
        $file = __DIR__ . '/handlers/' . str_replace('\\', '/', substr($class, strlen('WT\\Handlers\\'))) . '.php';
    } elseif (str_starts_with($class, 'WT\\')) {
        $file = __DIR__ . '/lib/' . str_replace('\\', '/', substr($class, strlen('WT\\'))) . '.php';
    }
    if ($file !== null && is_file($file)) {
        require $file;
    }
});

use WT\Env;
use WT\Http;
use WT\Router;
use WT\Handlers\AuthApi;
use WT\Handlers\BookingsApi;
use WT\Handlers\ContactRequestsApi;
use WT\Handlers\DashboardApi;
use WT\Handlers\MediaApi;
use WT\Handlers\PublicApi;
use WT\Handlers\SettingsApi;
use WT\Handlers\StatsApi;
use WT\Handlers\TranslateApi;
use WT\Handlers\UsersApi;

ini_set('display_errors', '0');
$debugLog = Env::get('debug_log');
if ($debugLog !== null && $debugLog !== '') {
    ini_set('error_log', $debugLog);
}
date_default_timezone_set(Env::get('timezone') ?? 'UTC');

// ─────────────────────────────── Routes ───────────────────────────────

// Public — Phase A : circuits. Phase B : destinations, categories,
    // services, témoignages, blog (+ compteur de vues), POST contact, POST bookings.
    Router::get('/api/circuits', [PublicApi::class, 'circuits']);
    Router::get('/api/circuits/{slug}', [PublicApi::class, 'circuitBySlug']);
    Router::get('/api/destinations', [PublicApi::class, 'destinations']);
    Router::get('/api/categories', [PublicApi::class, 'categories']);
    Router::get('/api/services', [PublicApi::class, 'services']);
    Router::get('/api/testimonials', [PublicApi::class, 'testimonials']);
    Router::post('/api/testimonials', [PublicApi::class, 'createTestimonial']);
    Router::get('/api/blog', [PublicApi::class, 'blog']);
Router::get('/api/blog/{slug}', [PublicApi::class, 'blogBySlug']);
Router::get('/api/blog-categories', [PublicApi::class, 'blogCategories']);
Router::get('/api/settings', [PublicApi::class, 'settings']);
Router::get('/api/exchange-rates', [PublicApi::class, 'exchangeRates']);
Router::post('/api/contact', [PublicApi::class, 'contact']);
Router::post('/api/bookings', [PublicApi::class, 'bookings']);
Router::post('/api/testimonials', [PublicApi::class, 'createTestimonial']);

// Authentification dashboard (cookie wt_session) : login/logout,
// forgot/reset + GET /api/auth/me — garde client du frontend statique.
AuthApi::registerRoutes();

// Dashboard — CRUD génériques (7 ressources), puis endpoints dédiés
// (rôles par route : users écritures admin, settings/stats lecture
// authentifiée, media/translate admin+éditeur…).
DashboardApi::registerRoutes();
BookingsApi::registerRoutes();
ContactRequestsApi::registerRoutes();
MediaApi::registerRoutes();
SettingsApi::registerRoutes();
StatsApi::registerRoutes();
TranslateApi::registerRoutes();
UsersApi::registerRoutes();

// ─────────────────────────────── Dispatch ───────────────────────────────

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
if (!is_string($path) || $path === '') {
    $path = '/';
}

// Garde anti-CSRF (remplace l'ancien jeton CSRF jamais validé côté PHP) :
// pour les méthodes mutantes, si un Origin est présent (toujours le cas pour
// un navigateur), son hôte doit être celui du site (app_url) ou de la requête.
// Absent = client non-navigateur (curl, tests) : autorisé.
// Exemption : POST /api/auth/login — la page de connexion doit rester
// accessible quel que soit le domaine servant le frontend (prévisualisations
// Vercel, domaines alternes) ; le login CSRF n'a pas d'état authentifié
// préexistant à exploiter ici.
$isLoginPath = rtrim($path, '/') === '/api/auth/login';
if (!$isLoginPath && in_array($method, ['POST', 'PATCH', 'PUT', 'DELETE'], true)) {
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if (is_string($origin) && $origin !== '') {
        $originHost = parse_url($origin, PHP_URL_HOST);
        $appHost = parse_url((string) (Env::get('app_url') ?? ''), PHP_URL_HOST);
        $requestHost = preg_replace('/:\d+$/', '', (string) ($_SERVER['HTTP_HOST'] ?? ''));
        $allowed = array_filter([
            is_string($appHost) ? strtolower($appHost) : null,
            is_string($requestHost) && $requestHost !== '' ? strtolower($requestHost) : null,
        ]);
        if (!is_string($originHost) || !in_array(strtolower($originHost), $allowed, true)) {
            Http::forbidden('Origine non autorisée');
        }
    }
}

try {
    Router::dispatch($method, $path);
} catch (\Throwable $e) {
    // 23505 → 409 (P2002), 23503 → 400 (P2003) — Http::termine la requête.
    \WT\Db::handleError($e);
    error_log('[api] ' . $e);
    Http::serverError();
}

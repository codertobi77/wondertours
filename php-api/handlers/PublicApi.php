<?php

declare(strict_types=1);

namespace WT\Handlers;

use WT\Circuits;
use WT\Db;
use WT\External;
use WT\Http;
use WT\MailTemplates;
use WT\Model;
use WT\RateLimiter;
use WT\Schemas;
use WT\Serial;
use WT\Validator;

/**
 * Endpoints publics (sans session) — port des routes app/api/* publiques.
 * Phase A : circuits. Phase B : destinations, categories, services,
 * témoignages, blog (+ compteur de vues), POST contact, POST bookings.
 *
 * Les emails Resend (confirmation visiteur + notification équipe) sont
 * « best effort » (sendEmailSafe, jamais bloquants), exactement comme
 * les routes Next d'origine : gabarits MailTemplates + External.
 */
final class PublicApi
{
    /** Mapping requestType formulaire → enum base (sejour→stay, autre→other). */
    private const REQUEST_TYPE_MAPPING = [
        'circuit' => 'circuit',
        'sejour' => 'stay',
        'stay' => 'stay',
        'hotel' => 'hotel',
        'info' => 'info',
        'autre' => 'other',
        'other' => 'other',
    ];

    // ─────────────────────────────── Circuits (Phase A) ───────────────────────────────

    private static function circuitJoins(): string
    {
        return 'LEFT JOIN destinations d ON d.id = t.destination_id';
    }

    /** SELECT circuit + colonnes préfixées de la destination jointe (d_). */
    private static function circuitSelect(): string
    {
        return 'SELECT t.*, '
            . Model::prefixed(Model::DESTINATION, 'd', 'd_')
            . ' FROM circuits t ' . self::circuitJoins();
    }

    /** GET /api/circuits — circuits actifs, filtres q/destination/category/featured/maxPrice/maxDuration. */
    public static function circuits(): never
    {
        $v = Validator::query();
        $page = $v->page();
        $pageSize = $v->pageSize();
        $q = $v->q();
        $destination = $v->optQueryParam('destination');
        $category = $v->optQueryParam('category');
        $featured = $v->boolQuery('featured');
        $maxPrice = $v->queryNum('maxPrice', 0);
        $maxDuration = $v->queryNum('maxDuration', 1, int: true);
        $v->fail();

        $where = ['t.is_active = true'];
        $params = [];
        if ($q !== null) {
            $where[] = '(t.title LIKE ? OR t.description LIKE ?)';
            $params[] = '%' . $q . '%';
            $params[] = '%' . $q . '%';
        }
        if ($destination !== null) {
            $where[] = 'd.slug = ?';
            $params[] = $destination;
        }
        if ($category !== null) {
            // categories: { some: { slug } } — table m-n "_CategoryToCircuit"
            // ("A" → categories.id, "B" → circuits.id).
            $where[] = 'EXISTS (SELECT 1 FROM ' . Db::quoteIdent('_CategoryToCircuit') . ' jx'
                . ' JOIN categories kx ON kx.id = jx.' . Db::quoteIdent('A')
                . ' WHERE jx.' . Db::quoteIdent('B') . ' = t.id AND kx.slug = ?)';
            $params[] = $category;
        }
        if ($featured !== null) {
            $where[] = $featured ? 't.is_featured = true' : 't.is_featured = false';
        }
        if ($maxPrice !== null) {
            $where[] = 't.price <= ?';
            $params[] = $maxPrice;
        }
        if ($maxDuration !== null) {
            $where[] = 't.duration_days <= ?';
            $params[] = $maxDuration;
        }
        $whereSql = ' WHERE ' . implode(' AND ', $where);

        $rows = Db::all(
            self::circuitSelect() . $whereSql
            . ' ORDER BY t.is_featured DESC, t.created_at DESC'
            . ' LIMIT ' . $pageSize . ' OFFSET ' . (($page - 1) * $pageSize),
            $params
        );
        $total = (int) Db::val(
            'SELECT COUNT(*) FROM circuits t ' . self::circuitJoins() . $whereSql,
            $params
        );

        Http::ok(Serial::list(Circuits::attach($rows), $total, $page, $pageSize));
    }

    /** GET /api/circuits/{slug} — circuit actif par slug, 404 « Circuit introuvable ». */
    public static function circuitBySlug(string $slug): never
    {
        $row = Db::one(
            self::circuitSelect() . ' WHERE t.slug = ? AND t.is_active = true LIMIT 1',
            [$slug]
        );
        if ($row === null) {
            Http::notFound('Circuit introuvable');
        }
        Http::ok(Circuits::attachOne($row));
    }

    // ─────────────────────────────── Listes publiques (Phase B) ───────────────────────────────

    /**
     * Liste paginée générique : WHERE, COUNT, LIMIT/OFFSET, enveloppe du
     * contrat {items, total, page, pageSize}.
     *
     * @param array{0: string, 1: array<int, string>} $where [conditions AND-joibables, params]
     */
    private static function paged(string $select, string $countFrom, array $where, string $orderBy, int $page, int $pageSize, \Closure $serialize): never
    {
        $whereSql = $where[0] === '' ? '' : ' WHERE ' . $where[0];
        $rows = Db::all(
            $select . $whereSql
            . ' ORDER BY ' . $orderBy
            . ' LIMIT ' . $pageSize . ' OFFSET ' . (($page - 1) * $pageSize),
            $where[1]
        );
        $total = (int) Db::val('SELECT COUNT(*) FROM ' . $countFrom . $whereSql, $where[1]);
        Http::ok(Serial::list(array_map($serialize, $rows), $total, $page, $pageSize));
    }

    /** GET /api/destinations — actives, q sur nom/pays, tri par nom (listDestinations). */
    public static function destinations(): never
    {
        $v = Validator::query();
        $page = $v->page();
        $pageSize = $v->pageSize();
        $q = $v->q();
        $v->fail();

        $where = ['t.is_active = true'];
        $params = [];
        if ($q !== null) {
            $where[] = '(t.name LIKE ? OR t.country LIKE ?)';
            $params[] = '%' . $q . '%';
            $params[] = '%' . $q . '%';
        }

        self::paged(
            'SELECT t.* FROM destinations t',
            'destinations t',
            [implode(' AND ', $where), $params],
            't.name ASC',
            $page,
            $pageSize,
            static fn (array $row): array => Serial::destination($row)
        );
    }

    /** GET /api/categories — actives, q sur nom, tri sortOrder puis nom (listCategories). */
    public static function categories(): never
    {
        $v = Validator::query();
        $page = $v->page();
        $pageSize = $v->pageSize();
        $q = $v->q();
        $v->fail();

        $where = ['t.is_active = true'];
        $params = [];
        if ($q !== null) {
            $where[] = 't.name LIKE ?';
            $params[] = '%' . $q . '%';
        }

        self::paged(
            'SELECT t.* FROM categories t',
            'categories t',
            [implode(' AND ', $where), $params],
            't.sort_order ASC, t.name ASC',
            $page,
            $pageSize,
            static fn (array $row): array => Serial::category($row)
        );
    }

    /** GET /api/services — actifs, q sur titre/description, tri sortOrder puis createdAt. */
    public static function services(): never
    {
        $v = Validator::query();
        $page = $v->page();
        $pageSize = $v->pageSize();
        $q = $v->q();
        $v->fail();

        $where = ['t.is_active = true'];
        $params = [];
        if ($q !== null) {
            $where[] = '(t.title LIKE ? OR t.description LIKE ?)';
            $params[] = '%' . $q . '%';
            $params[] = '%' . $q . '%';
        }

        self::paged(
            'SELECT t.* FROM services t',
            'services t',
            [implode(' AND ', $where), $params],
            't.sort_order ASC, t.created_at ASC',
            $page,
            $pageSize,
            static fn (array $row): array => Serial::service($row)
        );
    }

    /**
     * GET /api/testimonials — actifs uniquement (publication immédiate après
     * soumission, sans vérification admin requise ; le badge « vérifié »
     * reste informatif), filtre featured, q sur nom/texte, tri featured puis date.
     */
    public static function testimonials(): never
    {
        $v = Validator::query();
        $page = $v->page();
        $pageSize = $v->pageSize();
        $q = $v->q();
        $featured = $v->boolQuery('featured');
        $v->fail();

        $where = ['t.is_active = true'];
        $params = [];
        if ($featured !== null) {
            $where[] = $featured ? 't.is_featured = true' : 't.is_featured = false';
        }
        if ($q !== null) {
            $where[] = '(t.name LIKE ? OR t.text LIKE ?)';
            $params[] = '%' . $q . '%';
            $params[] = '%' . $q . '%';
        }

        self::paged(
            'SELECT t.* FROM testimonials t',
            'testimonials t',
            [implode(' AND ', $where), $params],
            't.is_featured DESC, t.date DESC',
            $page,
            $pageSize,
            static fn (array $row): array => Serial::testimonial($row)
        );
    }

    /** IP du client (dernier X-Forwarded-For, comme AuthApi). */
    private static function clientIp(): string
    {
        $forwarded = $_SERVER['HTTP_X_FORWARDED_FOR'] ?? null;
        if (is_string($forwarded) && $forwarded !== '') {
            $parts = array_map('trim', explode(',', $forwarded));
            $ip = end($parts);
            if (is_string($ip) && $ip !== '') {
                return $ip;
            }
        }
        return (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown');
    }

    /**
     * POST /api/translate — traduction publique à la demande (bouton
     * « Traduire » du formulaire de témoignage), rate-limitée par IP.
     * Même contrat que le endpoint dashboard (DeepL), sans session.
     */
    public static function translatePublic(): never
    {
        $limiter = new RateLimiter('public_translate', 10, 900);
        if (!$limiter->check(self::clientIp())) {
            Http::json(['error' => 'Trop de tentatives. Réessayez plus tard.'], 429);
        }
        $v = Validator::body();
        $v->texts('texts');
        $v->reqEnum('targetLocale', ['fr', 'en']);
        $v->enum('sourceLocale', ['fr', 'en']);
        $v->fail();
        $data = $v->d();

        if (!External::isDeeplConfigured()) {
            Http::serviceUnavailable("DeepL n'est pas configuré : définissez DEEPL_API_KEY (serveur)");
        }
        $texts = $data['texts'];
        $targetLang = (($data['targetLocale'] ?? 'en') === 'en') ? 'en-US' : 'fr';
        $source = $data['sourceLocale'] ?? null;
        try {
            $translated = External::translateTexts(array_values($texts), $targetLang, $source);
        } catch (\RuntimeException) {
            Http::serverError('Échec de la traduction');
        }
        $out = [];
        $i = 0;
        foreach (array_keys($texts) as $key) {
            $out[$key] = $translated[$i++];
        }
        Http::ok(['texts' => $out]);
    }

    /**
     * POST /api/testimonials — témoignage laissé par un visiteur depuis
     * le site public. Publication immédiate (defaults base : isActive=true,
     * isVerified=false) ; l'équipe est notifiée par email et conserve la
     * modération (suppression / masquage) dans le dashboard. 201 {message, id}.
     */
    public static function createTestimonial(): never
    {
        $v = Validator::body();
        Schemas::testimonialPublicCreate($v);
        $v->fail();
        $data = $v->d();

        // Honeypot anti-spam : le champ caché « website » ne doit rester
        // vide que pour un humain. Un robot reçoit un 201 sans insertion.
        if (!empty($data['website'])) {
            Http::created(['message' => 'Témoignage envoyé avec succès', 'id' => null]);
        }

        $country = self::emptyToNull($data['country'] ?? null);
        $circuitId = $data['circuitId'] ?? null;
        $circuitTitle = $circuitId !== null
            ? (Db::val('SELECT title FROM circuits WHERE id = ?', [$circuitId]) ?? null)
            : null;

        // Traduction automatique best effort (DeepL) : l'avis est stocké
        // dans les deux langues quand possible. Un échec DeepL n'est
        // JAMAIS bloquant — repli sur le texte d'origine et 201 normal.
        $original = $data['text'];
        $lang = $data['lang'] ?? 'fr';
        $textEn = null;
        // Traduction éventuellement fournie par le bouton « Traduire » du
        // formulaire : elle prime sur la traduction serveur ci-dessous.
        $clientEn = isset($data['textEn']) && is_string($data['textEn']) && trim($data['textEn']) !== '' ? trim($data['textEn']) : null;
        $clientFr = isset($data['textFr']) && is_string($data['textFr']) && trim($data['textFr']) !== '' ? trim($data['textFr']) : null;
        if ($lang === 'en') {
            // Visiteur anglophone : le texte EN va en textEn, la colonne
            // FR reçoit la traduction (bouton ou DeepL ; repli = original).
            $textEn = $original;
            if ($clientFr !== null) {
                $data['text'] = $clientFr;
            } elseif (External::isDeeplConfigured()) {
                try {
                    $data['text'] = External::translateTexts([$original], 'fr', 'en-US')[0];
                } catch (\RuntimeException $e) {
                    $data['text'] = $original;
                }
            }
        } elseif ($clientEn !== null) {
            $textEn = $clientEn;
        } elseif (External::isDeeplConfigured()) {
            // Visiteur francophone : traduction EN best effort pour textEn.
            try {
                $textEn = External::translateTexts([$original], 'en-US', 'fr')[0];
            } catch (\RuntimeException $e) {
                $textEn = null;
            }
        }

        $id = Db::uuid();
        $now = self::now();
        // Date du témoignage : celle fournie par le formulaire (date du jour
        // ajoutée côté client à la soumission), sinon aujourd'hui côté serveur.
        $date = $data['date'] ?? gmdate('Y-m-d');
        Db::run(
            'INSERT INTO testimonials'
            . ' (id, name, country, rating, text, text_en, circuit_id, date, is_verified, is_featured, is_active, created_at, updated_at)'
            . ' VALUES (?, ?, ?, ?, ?, ?, ?, ?, false, false, true, ?, ?)',
            [
                $id,
                $data['name'],
                $country,
                $data['rating'],
                $data['text'],
                $textEn,
                $circuitId,
                $date,
                $now,
                $now,
            ]
        );

        // Notification interne best effort (comme contact / bookings) —
        // elle montre toujours le texte original saisi par le visiteur.
        $notification = MailTemplates::testimonialNotificationEmail([
            'name' => $data['name'],
            'country' => $country,
            'rating' => $data['rating'],
            'circuit' => $circuitTitle,
            'date' => $date,
            'text' => $original,
        ]);
        External::sendEmailSafe([
            'to' => External::getTeamEmails(),
            'subject' => $notification['subject'],
            'html' => $notification['html'],
        ]);

        Http::created(['message' => 'Témoignage envoyé avec succès', 'id' => $id]);
    }

    private static function blogJoins(): string
    {
        return 'LEFT JOIN blog_categories bc ON bc.id = t.category_id'
            . ' LEFT JOIN users a ON a.id = t.author_id';
    }

    /** SELECT article + relations préfixées category (bc_) et author (a_). */
    private static function blogSelect(): string
    {
        return 'SELECT t.*, '
            . Model::prefixed(Model::BLOG_CATEGORY, 'bc', 'bc_') . ', '
            . Model::prefixed(Model::USER, 'a', 'a_')
            . ' FROM blog_posts t ' . self::blogJoins();
    }

    /** GET /api/blog — publiés ; filtres q, category (slug), featured ; relations category+author. */
    public static function blog(): never
    {
        $v = Validator::query();
        $page = $v->page();
        $pageSize = $v->pageSize();
        $q = $v->q();
        $category = $v->optQueryParam('category');
        $featured = $v->boolQuery('featured');
        $v->fail();

        $where = ['t.is_published = true'];
        $params = [];
        if ($q !== null) {
            $where[] = '(t.title LIKE ? OR t.excerpt LIKE ?)';
            $params[] = '%' . $q . '%';
            $params[] = '%' . $q . '%';
        }
        if ($category !== null) {
            $where[] = 'bc.slug = ?';
            $params[] = $category;
        }
        if ($featured !== null) {
            $where[] = $featured ? 't.is_featured = true' : 't.is_featured = false';
        }

        self::paged(
            self::blogSelect(),
            'blog_posts t ' . self::blogJoins(),
            [implode(' AND ', $where), $params],
            't.is_featured DESC, t.published_at DESC',
            $page,
            $pageSize,
            static fn (array $row): array => Serial::blogPost($row, true)
        );
    }

    /**
     * GET /api/blog/{slug} — article publié ; le compteur de vues est
     * incrémenté après sérialisation (la réponse rend le total d'avant,
     * comme le void …catch() asynchrone côté Next).
     */
    public static function blogBySlug(string $slug): never
    {
        $row = Db::one(
            self::blogSelect() . ' WHERE t.slug = ? AND t.is_published = true LIMIT 1',
            [$slug]
        );
        if ($row === null) {
            Http::notFound('Article introuvable');
        }
        $post = Serial::blogPost($row, true);
        // Best effort — jamais bloquant pour la réponse. @updatedAt Prisma
        // est également rafraîchi par l'update des vues.
        try {
            Db::run('UPDATE blog_posts SET views = views + 1, updated_at = NOW() WHERE id = ?', [$row['id']]);
        } catch (\Throwable) {
            // ignoré, comme .catch(() => {}) côté Next
        }
        Http::ok($post);
    }

    /**
     * GET /api/blog-categories — actives, tri sortOrder puis nom
     * (miroir de categories() sur la table blog_categories) : filtres de
     * catégories du blog pour l'export statique du frontend.
     */
    public static function blogCategories(): never
    {
        $v = Validator::query();
        $page = $v->page();
        $pageSize = $v->pageSize();
        $v->fail();

        self::paged(
            'SELECT t.* FROM blog_categories t',
            'blog_categories t',
            ['t.is_active = true', []],
            't.sort_order ASC, t.name ASC',
            $page,
            $pageSize,
            static fn (array $row): array => Serial::blogCategory($row)
        );
    }

    /**
     * GET /api/settings — paramètres publics pour l'export statique du
     * frontend : liste blanche stricte (biographies du fondateur + infos
     * publiques du footer : site, contact, réseaux sociaux), rien d'autre de
     * la table settings n'est exposé sans session. Enveloppe de
     * pagination standard pour s'accorder aux lecteurs du frontend.
     */
    public static function settings(): never
    {
        $v = Validator::query();
        $page = $v->page();
        $pageSize = $v->pageSize();
        $v->fail();

        $whitelist = [
            'founder_bio_fr',
            'founder_bio_en',
            'site_name',
            'site_description',
            'site_description_en',
            'contact_email',
            'contact_phone',
            'contact_address',
            'social_facebook',
            'social_instagram',
            'social_youtube',
            'whatsapp_number',
            'map_latitude',
            'map_longitude',
            'map_zoom',
        ];
        $keyCol = Db::driver() === 'pgsql' ? '"key"' : '`key`';
        $where = 't.' . $keyCol . ' IN (' . implode(', ', array_fill(0, count($whitelist), '?')) . ')';

        self::paged(
            'SELECT t.* FROM settings t',
            'settings t',
            [$where, $whitelist],
            't.' . $keyCol . ' ASC',
            $page,
            $pageSize,
            static fn (array $row): array => Serial::setting($row)
        );
    }

    // ─────────────────────────────── POST contact ───────────────────────────────

    /** POST /api/contact — crée la demande (statut new), 201 {message, id}. */
    public static function contact(): never
    {
        $v = Validator::body();
        $v->str('name', 2, 255);
        $v->email('email', required: true);
        $v->optStr('phone', 50, nullable: false);
        $v->optStr('subject', 255, nullable: false);
        $v->enum('requestType', array_keys(self::REQUEST_TYPE_MAPPING), 'info', nullable: false);
        $v->optDateOrEmpty('travelDate');
        $v->optNum('travelers', 1, 100, int: true, nullable: false);
        $v->str('message', 10, 5000);
        $v->enum('lang', ['fr', 'en'], 'fr', nullable: false);
        $v->fail();
        $data = $v->d();

        $requestType = self::REQUEST_TYPE_MAPPING[$data['requestType'] ?? 'info'];
        $phone = self::emptyToNull($data['phone'] ?? null);      // "" → null (|| null)
        $subject = self::emptyToNull($data['subject'] ?? null);

        $id = Db::uuid();
        $now = self::now();
        Db::run(
            'INSERT INTO contact_requests'
            . ' (id, name, email, phone, subject, request_type, travel_date, travelers, message, status, created_at, updated_at)'
            . ' VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [
                $id,
                $data['name'],
                $data['email'],
                $phone,
                $subject,
                $requestType,
                $data['travelDate'] ?? null,
                $data['travelers'] ?? null,
                $data['message'],
                'new',
                $now,
                $now,
            ]
        );

        // Emails best effort, comme la route Next d'origine : accusé de
        // réception au visiteur + notification interne (reply-to visiteur).
        $confirmation = MailTemplates::contactConfirmationEmail([
            'name' => $data['name'],
            'requestType' => $requestType,
            'locale' => $data['lang'] ?? 'fr',
        ]);
        External::sendEmailSafe([
            'to' => $data['email'],
            'subject' => $confirmation['subject'],
            'html' => $confirmation['html'],
        ]);
        $notification = MailTemplates::contactNotificationEmail([
            'name' => $data['name'],
            'email' => $data['email'],
            'phone' => $phone,
            'subject' => $subject,
            'requestType' => $requestType,
            'travelDate' => $data['travelDate'] ?? null,
            'travelers' => $data['travelers'] ?? null,
            'message' => $data['message'],
        ]);
        External::sendEmailSafe([
            'to' => External::getTeamEmails(),
            'replyTo' => $data['email'],
            'subject' => $notification['subject'],
            'html' => $notification['html'],
        ]);

        Http::created(['message' => 'Demande envoyée avec succès', 'id' => $id]);
    }

    // ─────────────────────────────── POST bookings ───────────────────────────────

    /** Référence lisible unique : WT-XXXXXX (base 36, 6 caractères, complétée de zéros). */
    private static function generateBookingReference(): string
    {
        for ($attempt = 0; $attempt < 5; $attempt++) {
            $ref = 'WT-' . str_pad(
                substr(strtoupper(base_convert((string) random_int(0, 4294967295), 10, 36)), 0, 6),
                6,
                '0',
                STR_PAD_LEFT
            );
            if (Db::val('SELECT id FROM bookings WHERE booking_reference = ?', [$ref]) === null) {
                return $ref;
            }
        }
        throw new \RuntimeException('Impossible de générer une référence de réservation unique');
    }

    /**
     * POST /api/bookings — référence unique, statut pending, totalPrice =
     * prix du circuit × participants (défaut 1) quand un circuit est fourni.
     */
    public static function bookings(): never
    {
        $v = Validator::body();
        $v->optUuid('circuitId', nullable: false);
        $v->enum('type', ['circuit', 'stay', 'hotel'], 'circuit', nullable: false);
        $v->str('name', 2, 255);
        $v->email('email', required: true);
        $v->optStr('phone', 50, nullable: false);
        $v->optDateOrEmpty('travelDate');
        $v->optDateOrEmpty('returnDate');
        $v->optNum('participants', 1, 100, int: true, nullable: false);
        $v->optStr('notes', 5000, nullable: false);
        $v->enum('lang', ['fr', 'en'], 'fr', nullable: false);
        $v->fail();
        $data = $v->d();

        // Si un circuit est fourni, il doit exister et être actif
        // (getCircuitById + garde isActive du route handler Next).
        $circuit = null;
        if ($data['circuitId'] !== null) {
            $circuit = Db::one('SELECT * FROM circuits WHERE id = ?', [$data['circuitId']]);
            if ($circuit === null || !self::pgBool($circuit['is_active'])) {
                Http::badRequest('Circuit invalide ou introuvable');
            }
        }

        // totalPrice = prix × participants (défaut 1) — Number(price) × n.
        $totalPrice = null;
        if ($circuit !== null) {
            $totalPrice = (float) $circuit['price'] * ($data['participants'] ?? 1);
        }

        $bookingId = Db::uuid();
        $bookingRef = self::generateBookingReference();
        Db::run(
            'INSERT INTO bookings'
            . ' (id, booking_reference, type, circuit_id, customer_name, customer_email, customer_phone,'
            . ' travel_date, return_date, participants, total_price, currency, notes, status, created_at, updated_at)'
            . ' VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [
                $bookingId,
                $bookingRef,
                $data['type'],
                $data['circuitId'] ?? null,
                $data['name'],
                $data['email'],
                self::emptyToNull($data['phone'] ?? null),      // "" → null (|| null)
                $data['travelDate'] ?? null,
                $data['returnDate'] ?? null,
                $data['participants'] ?? null,
                $totalPrice,
                $circuit !== null && is_string($circuit['currency'] ?? null) && $circuit['currency'] !== ''
                    ? $circuit['currency']
                    : 'XOF', // devise du circuit réservé (défaut XOF)
                self::emptyToNull($data['notes'] ?? null),
                'pending',
                self::now(),
                self::now(),
            ]
        );
        $row = Db::one('SELECT * FROM bookings WHERE id = ?', [$bookingId]);
        $booking = Serial::booking($row);

        // Emails best effort, comme la route Next d'origine : confirmation
        // au client + notification interne (pas de reply-to, comme côté Next).
        $emailData = [
            'name' => $booking['customerName'],
            'bookingReference' => $booking['bookingReference'],
            'circuitTitle' => $circuit !== null ? (string) $circuit['title'] : null,
            'type' => $booking['type'],
            'travelDate' => $booking['travelDate'],
            'returnDate' => $booking['returnDate'],
            'participants' => $booking['participants'],
            'totalPrice' => $booking['totalPrice'],
            'currency' => $booking['currency'],
        ];
        $isEnBooking = (($data['lang'] ?? 'fr') === 'en');
        $visitorData = $emailData;
        if ($isEnBooking && $circuit !== null && !empty($circuit['title_en'])) {
            $visitorData['circuitTitle'] = (string) $circuit['title_en'];
        }
        $visitorData['locale'] = $isEnBooking ? 'en' : 'fr';
        $confirmation = MailTemplates::bookingConfirmationEmail($visitorData);
        External::sendEmailSafe([
            'to' => $booking['customerEmail'],
            'subject' => $confirmation['subject'],
            'html' => $confirmation['html'],
        ]);
        $notification = MailTemplates::bookingNotificationEmail($emailData + [
            'customerEmail' => $booking['customerEmail'],
            'customerPhone' => $booking['customerPhone'],
            'notes' => $booking['notes'],
        ]);
        External::sendEmailSafe([
            'to' => External::getTeamEmails(),
            'subject' => $notification['subject'],
            'html' => $notification['html'],
        ]);

        Http::created([
            'message' => 'Réservation enregistrée avec succès',
            'id' => $booking['id'],
            'bookingReference' => $booking['bookingReference'],
            'totalPrice' => $booking['totalPrice'],
            'currency' => $booking['currency'],
            'status' => $booking['status'],
        ]);
    }

    // ─────────────────────────────── Internes ───────────────────────────────

    /** équivalent JS `x || null` sur les chaînes trimmées : "" → null. */
    private static function emptyToNull(?string $value): ?string
    {
        return $value === '' ? null : $value;
    }

    /** Booléen PDO/pgsql ('t'/'f', true/false, '1'/'0'). */
    private static function pgBool(mixed $value): bool
    {
        return $value === true || $value === 't' || $value === 1 || $value === '1';
    }

    /** Horodatage UTC microsecondes — @default(now())/@updatedAt de Prisma. */
    private static function now(): string
    {
        return (new \DateTimeImmutable('now', new \DateTimeZone('UTC')))->format('Y-m-d H:i:s.u');
    }
    /** GET /api/exchange-rates — taux de change en temps réel (frankfurter.app). */
    public static function exchangeRates(): never
    {
        $url = 'https://api.frankfurter.app/latest?from=XOF&to=EUR,USD';
        $curl = curl_init();
        curl_setopt_array($curl, [
            CURLOPT_URL => $url,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 10,
            CURLOPT_SSL_VERIFYPEER => true,
        ]);
        $raw = curl_exec($curl);
        $status = (int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
        curl_close($curl);

        $rates = ['XOF' => 1.0];
        if (is_string($raw) && $status === 200) {
            $data = json_decode($raw, true);
            if (is_array($data) && isset($data['rates']) && is_array($data['rates'])) {
                foreach (['EUR', 'USD'] as $cur) {
                    if (isset($data['rates'][$cur]) && is_numeric($data['rates'][$cur]) && (float) $data['rates'][$cur] > 0) {
                        $rates[$cur] = 1.0 / (float) $data['rates'][$cur];
                    }
                }
            }
        }
        Http::ok(['base' => 'XOF', 'rates' => $rates]);
    }

}

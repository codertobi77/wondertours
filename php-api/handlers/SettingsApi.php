<?php

declare(strict_types=1);

namespace WT\Handlers;

use WT\Auth;
use WT\Db;
use WT\Http;
use WT\Router;
use WT\Schemas;
use WT\Serial;
use WT\Support;
use WT\Validator;

/**
 * Paramètres dashboard — port de app/api/dashboard/settings :
 * GET {items} (trié par clé, SANS enveloppe de pagination) et PUT upsert
 * groupé (value toujours écrite, description seulement si fournie).
 */
final class SettingsApi
{
    public static function registerRoutes(): void
    {
        Router::get('/api/dashboard/settings', [self::class, 'list']);
        Router::put('/api/dashboard/settings', [self::class, 'put']);
    }

    /** GET — tout rôle authentifié ; orderBy key asc. */
    public static function list(): never
    {
        Auth::requireSession();
        $keyCol = Db::driver() === 'pgsql' ? '"key"' : '`key`';
        $rows = Db::all('SELECT * FROM settings ORDER BY ' . $keyCol . ' ASC');
        Http::ok([
            'items' => array_map(static fn (array $row): array => Serial::setting($row), $rows),
        ]);
    }

    /** PUT — admin+éditeur ; upsert groupé, items dans l'ordre d'entrée. */
    public static function put(): never
    {
        Auth::requireSession(['admin', 'editor']);

        $v = Validator::body();
        $entries = Schemas::settingsPut($v);
        $v->fail();

        $items = Db::transaction(static function () use ($entries): array {
            $out = [];
            foreach ($entries as $entry) {
                $out[] = self::upsert($entry);
            }
            return $out;
        });

        Http::ok(['items' => $items, 'message' => 'Paramètres enregistrés']);
    }

    /**
     * Upsert atomique (INSERT … ON CONFLICT, comme l'upsert natif Prisma) :
     * value toujours écrite, description seulement quand fournie
     * (hasDescription — `!== undefined` côté Next), updated_at systématique.
     *
     * @param array{key: string, value: ?string, description?: ?string, hasDescription: bool} $entry
     */
    private static function upsert(array $entry): array
    {
        $hasDescription = $entry['hasDescription'];
        $id = Db::uuid();
        // Dialecte selon le pilote : PostgreSQL (fallback Aiven) → ON CONFLICT
        // + "key" entre guillemets doubles ; MySQL → ON DUPLICATE KEY UPDATE.
        $isPgsql = Db::driver() === 'pgsql';
        $keyCol = $isPgsql ? '"key"' : '`key`';
        $columns = ['id', $keyCol, 'value'];
        $params = [$id, $entry['key'], $entry['value']];
        if ($hasDescription) {
            $columns[] = 'description';
            $params[] = $entry['description'];
        }
        $columns[] = 'updated_at';
        $params[] = Support::now();

        $placeholders = implode(', ', array_fill(0, count($params), '?'));
        if ($isPgsql) {
            $updateParts = ['value = EXCLUDED.value'];
            if ($hasDescription) {
                $updateParts[] = 'description = EXCLUDED.description';
            }
            $updateParts[] = 'updated_at = EXCLUDED.updated_at';
            $sql = 'INSERT INTO settings (' . implode(', ', $columns) . ')'
                . ' VALUES (' . $placeholders . ')'
                . ' ON CONFLICT ("key") DO UPDATE SET ' . implode(', ', $updateParts);
        } else {
            $updateParts = ['value = VALUES(value)'];
            if ($hasDescription) {
                $updateParts[] = 'description = VALUES(description)';
            }
            $updateParts[] = 'updated_at = VALUES(updated_at)';
            $sql = 'INSERT INTO settings (' . implode(', ', $columns) . ')'
                . ' VALUES (' . $placeholders . ')'
                . ' ON DUPLICATE KEY UPDATE ' . implode(', ', $updateParts);
        }

        Db::run($sql, $params);
        $row = Db::one('SELECT * FROM settings WHERE ' . $keyCol . ' = ?', [$entry['key']]);
        return Serial::setting($row ?? []);
    }
}

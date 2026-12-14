#!/usr/bin/env bash
# Smoke test de l'API Wonder Tours.
# Usage : ./scripts/smoke-api.sh [BASE_URL]
# Nécessite un serveur démarré (bun run dev, ou l'API PHP : php -S depuis
# php-api/ avec router-dev.php) et une base seedée (bun run db:seed).
# Crée une demande de contact et une réservation puis les supprime de la base
# via psql (DATABASE_URL lu dans .env).
#
# SMOKE_API_ONLY=1 : cible l'API PHP (php-api/) — ignore les vérifications
# des pages Next.js (/dashboard…), servies par le frontend et non par l'API.

set -euo pipefail

BASE_URL="${1:-http://localhost:3000}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(dirname "$SCRIPT_DIR")"

PASS=0
FAIL=0
BOOKING_ID=""
CONTACT_ID=""
SMOKE_USER_EMAIL=""
ADMIN_JAR="$(mktemp)"
EDITOR_JAR="$(mktemp)"
LOGOUT_JAR="$(mktemp)"

# ───────────────────────── Helpers ─────────────────────────

check() {
  local label="$1"
  local expected="$2"
  local actual="$3"
  if [ "$actual" = "$expected" ]; then
    PASS=$((PASS + 1))
    printf "✓ %s\n" "$label"
  else
    FAIL=$((FAIL + 1))
    printf "✗ %s (attendu %s, obtenu %s)\n" "$label" "$expected" "$actual" >&2
  fi
}

# check_json <label> <expected> <json> <champ python>
check_json() {
  local label="$1" expected="$2" json="$3" expr="$4"
  local actual
  actual=$(echo "$json" | python3 -c "import json,sys; d=json.load(sys.stdin); print($expr)" 2>/dev/null || echo "PARSE_ERROR")
  check "$label" "$expected" "$actual"
}

# env_value <CLÉ> — valeur du .env, guillemets encadrants retirés
# (convention dotenv, cf. gen-config-local.php : sans ce retrait, le
# DATABASE_URL quoté du .env rendait le psql de cleanup invalide —
# échec silencieux, lignes de test jamais supprimées).
env_value() {
  local v
  v=$(grep -E "^$1=" "$ROOT_DIR/.env" | head -1 | cut -d= -f2-)
  case $v in
    '"'*'"') v=${v#?}; v=${v%?} ;;
    "'"*"'"  ) v=${v#?}; v=${v%?} ;;
  esac
  printf '%s' "$v"
}

cleanup() {
  set +e
  if [ -n "$BOOKING_ID" ] || [ -n "$CONTACT_ID" ] || [ -n "$TESTIMONIAL_ID" ] || [ -n "$SMOKE_USER_EMAIL" ]; then
    # Nettoyage via l'API admin (cookie jar) — fonctionne même sans psql/DB_URL.
    if [ -f "$ADMIN_JAR" ]; then
      # Balayage best effort : supprime les enregistrements « Smoke Test » laissés
      # par d'anciens runs dont le nettoyage avait échoué.
      SMOKE_TEST_IDS=$(curl -s -b "$ADMIN_JAR" "$BASE_URL/api/dashboard/testimonials?pageSize=100" \
        | python3 -c "import json,sys; d=json.load(sys.stdin); print(' '.join(x['id'] for x in d.get('items',[]) if x.get('name')=='Smoke Test'))" 2>/dev/null)
      for sid in $SMOKE_TEST_IDS; do
        curl -s -b "$ADMIN_JAR" -X DELETE "$BASE_URL/api/dashboard/testimonials/$sid" >/dev/null 2>&1
      done
      SMOKE_BOOKING_IDS=$(curl -s -b "$ADMIN_JAR" "$BASE_URL/api/dashboard/bookings?pageSize=100" \
        | python3 -c "import json,sys; d=json.load(sys.stdin); print(' '.join(x['id'] for x in d.get('items',[]) if x.get('customerName')=='Smoke Test'))" 2>/dev/null)
      for bid in $SMOKE_BOOKING_IDS; do
        curl -s -b "$ADMIN_JAR" -X DELETE "$BASE_URL/api/dashboard/bookings/$bid" >/dev/null 2>&1
      done
      [ -n "$TESTIMONIAL_ID" ] && curl -s -b "$ADMIN_JAR" -X DELETE "$BASE_URL/api/dashboard/testimonials/$TESTIMONIAL_ID" >/dev/null 2>&1
      [ -n "$BOOKING_ID" ] && curl -s -b "$ADMIN_JAR" -X DELETE "$BASE_URL/api/dashboard/bookings/$BOOKING_ID" >/dev/null 2>&1
      [ -n "$CONTACT_ID" ] && curl -s -b "$ADMIN_JAR" -X DELETE "$BASE_URL/api/dashboard/contact-requests/$CONTACT_ID" >/dev/null 2>&1
      [ -n "$SMOKE_USER_EMAIL" ] && :
    fi
    DB_URL=$(env_value DATABASE_URL)
    if [ -n "$DB_URL" ]; then
      [ -n "$BOOKING_ID" ] && psql "${DB_URL%%\?*}" -q -c "DELETE FROM bookings WHERE id='$BOOKING_ID';" >/dev/null 2>&1
      [ -n "$CONTACT_ID" ] && psql "${DB_URL%%\?*}" -q -c "DELETE FROM contact_requests WHERE id='$CONTACT_ID';" >/dev/null 2>&1
      [ -n "$TESTIMONIAL_ID" ] && psql "${DB_URL%%\?*}" -q -c "DELETE FROM testimonials WHERE id='$TESTIMONIAL_ID';" >/dev/null 2>&1
      [ -n "$SMOKE_USER_EMAIL" ] && psql "${DB_URL%%\?*}" -q -c "DELETE FROM users WHERE email='$SMOKE_USER_EMAIL';" >/dev/null 2>&1
    fi
  fi
  rm -f "$ADMIN_JAR" "$EDITOR_JAR" "$LOGOUT_JAR"
  set -e
}
trap cleanup EXIT

echo "── Smoke API sur $BASE_URL ──"

# ───────────────────── Endpoints publics ─────────────────────

check "GET /api/circuits" 200 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/circuits")"
check "GET /api/circuits?featured=true" 200 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/circuits?featured=true")"
check "GET /api/circuits/maxPrice invalide" 400 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/circuits?maxPrice=abc")"

CIRCUIT_SLUG=$(curl -s "$BASE_URL/api/circuits?pageSize=1" | python3 -c "import json,sys; print(json.load(sys.stdin)['items'][0]['slug'])")
check "GET /api/circuits/[slug]" 200 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/circuits/$CIRCUIT_SLUG")"
check "GET /api/circuits/[slug] inexistant" 404 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/circuits/slug-inexistant-xyz")"

check "GET /api/destinations" 200 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/destinations")"
DEST_SLUG=$(curl -s "$BASE_URL/api/destinations" | python3 -c "import json,sys; print(json.load(sys.stdin)['items'][0]['slug'])")
check "GET /api/circuits?destination" 200 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/circuits?destination=$DEST_SLUG")"
check "GET /api/categories" 200 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/categories")"
check "GET /api/services" 200 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/services")"
check "GET /api/testimonials" 200 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/testimonials")"
check "GET /api/blog" 200 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/blog")"
BLOG_SLUG=$(curl -s "$BASE_URL/api/blog?pageSize=1" | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['items'][0]['slug'] if d.get('items') else '')")
if [ -n "$BLOG_SLUG" ]; then
  check "GET /api/blog/[slug]" 200 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/blog/$BLOG_SLUG")"
fi

# Extensions pour l'export statique du frontend (pages publiques).
check "GET /api/blog-categories" 200 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/blog-categories")"
SETTINGS_JSON=$(curl -s "$BASE_URL/api/settings")
check "GET /api/settings" 200 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/settings")"
check_json "  liste blanche (clés autorisées uniquement)" "True" "$SETTINGS_JSON" "all(i['key'] in ('founder_bio_fr', 'founder_bio_en', 'site_name', 'site_description', 'site_description_en', 'contact_email', 'contact_phone', 'contact_address', 'social_facebook', 'social_instagram', 'social_youtube', 'whatsapp_number', 'map_latitude', 'map_longitude', 'map_zoom') for i in d['items'])"

# ───────────────────── Écritures publiques ─────────────────────

CONTACT_JSON=$(curl -s -X POST "$BASE_URL/api/contact" -H "Content-Type: application/json" \
  -d '{"name":"Smoke Test","email":"smoke@example.com","requestType":"sejour","travelers":2,"message":"Message de test smoke suffisamment long."}')
check "POST /api/contact" "Demande envoyée avec succès" "$(echo "$CONTACT_JSON" | python3 -c "import json,sys; print(json.load(sys.stdin)['message'])")"
CONTACT_ID=$(echo "$CONTACT_JSON" | python3 -c "import json,sys; print(json.load(sys.stdin)['id'])")

check "POST /api/contact invalide" 400 "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/api/contact" -H "Content-Type: application/json" -d '{"name":"X","email":"pas-un-email","message":"court"}')"

TESTIMONIAL_JSON=$(curl -s -X POST "$BASE_URL/api/testimonials" -H "Content-Type: application/json" \
  -d '{"name":"Smoke Test","rating":5,"text":"Témoignage de test smoke suffisamment long pour la validation."}')
check "POST /api/testimonials" "Témoignage envoyé avec succès" "$(echo "$TESTIMONIAL_JSON" | python3 -c "import json,sys; print(json.load(sys.stdin)['message'])")"
TESTIMONIAL_ID=$(echo "$TESTIMONIAL_JSON" | python3 -c "import json,sys; print(json.load(sys.stdin)['id'])" 2>/dev/null || echo "")

check "POST /api/testimonials invalide" 400 "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/api/testimonials" -H "Content-Type: application/json" -d '{"name":"X","rating":9,"text":"court"}')"

HONEY_JSON=$(curl -s -X POST "$BASE_URL/api/testimonials" -H "Content-Type: application/json" \
  -d '{"name":"Bot Spam","rating":5,"text":"Témoignage robot avec champ caché rempli.","website":"http://spam.example"}')
check "POST /api/testimonials honeypot" 201 "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/api/testimonials" -H "Content-Type: application/json" -d '{"name":"Bot Spam","rating":5,"text":"Témoignage robot avec champ caché rempli.","website":"http://spam.example"}')"
check_json "  honeypot : rien inséré (id null)" "True" "$HONEY_JSON" "d['id'] is None"

CIRCUIT_ID=$(curl -s "$BASE_URL/api/circuits?pageSize=1" | python3 -c "import json,sys; print(json.load(sys.stdin)['items'][0]['id'])")
BOOKING_JSON=$(curl -s -X POST "$BASE_URL/api/bookings" -H "Content-Type: application/json" \
  -d "{\"circuitId\":\"$CIRCUIT_ID\",\"type\":\"circuit\",\"name\":\"Smoke Test\",\"email\":\"smoke@example.com\",\"participants\":2}")
BOOKING_ID=$(echo "$BOOKING_JSON" | python3 -c "import json,sys; print(json.load(sys.stdin)['id'])" 2>/dev/null || echo "")
if [ -n "$BOOKING_ID" ]; then
  check "POST /api/bookings" 1 1
  check_json "  référence WT-XXXXXX" "True" "$BOOKING_JSON" "bool(__import__('re').match(r'^WT-[A-Z0-9]{6}$', d['bookingReference']))"
else
  check "POST /api/bookings" 1 0
fi
check "POST /api/bookings circuit inconnu" 400 "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/api/bookings" -H "Content-Type: application/json" -d '{"circuitId":"00000000-0000-0000-0000-000000000000","name":"X Test","email":"x@example.com"}')"

# ───────────────────── Authentification ─────────────────────
# Comptes créés par le seed (bun run db:seed) depuis le .env.
ADMIN_EMAIL=$(env_value ADMIN_EMAIL)
ADMIN_PASSWORD=$(env_value ADMIN_PASSWORD)
EDITOR_EMAIL=$(env_value EDITOR_EMAIL)
EDITOR_PASSWORD=$(env_value EDITOR_PASSWORD)

if [ -z "${SMOKE_API_ONLY:-}" ]; then
  check "GET /dashboard sans session → redirection login" 307 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/dashboard")"
fi
check "GET /api/dashboard/users sans session" 401 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/dashboard/users")"
check "GET /api/auth/me sans session → 401" 401 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/auth/me")"
check "POST /api/auth/login mauvais mot de passe" 401 "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/api/auth/login" -H "Content-Type: application/json" -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"mauvais\"}")"

LOGIN_JSON=$(curl -s -c "$ADMIN_JAR" -X POST "$BASE_URL/api/auth/login" -H "Content-Type: application/json" -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}")
check_json "POST /api/auth/login (admin)" "admin" "$LOGIN_JSON" "d['user']['role']"

# Mot de passe oublié : réponse 200 générique (anti-énumération),
# token invalide refusé, pages publiques accessibles sans session.
FORGOT_JSON=$(curl -s -X POST "$BASE_URL/api/auth/forgot-password" -H "Content-Type: application/json" -d '{"email":"inconnu-smoke@wondertoursandservices.com"}')
check "POST /api/auth/forgot-password (email inconnu) → 200 générique" 200 "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/api/auth/forgot-password" -H "Content-Type: application/json" -d '{"email":"inconnu-smoke@wondertoursandservices.com"}')"
check_json "  message anti-énumération" "Si un compte actif existe avec cet email, un lien de réinitialisation vient d'être envoyé." "$FORGOT_JSON" "d['message']"
check "POST /api/auth/forgot-password (admin, email réel) → 200" 200 "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/api/auth/forgot-password" -H "Content-Type: application/json" -d "{\"email\":\"$ADMIN_EMAIL\"}")"
check "POST /api/auth/reset-password token invalide → 400" 400 "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/api/auth/reset-password" -H "Content-Type: application/json" -d '{"token":"0000000000000000000000000000000000000000000000000000000000000000","password":"motdepasse123"}')"
check "POST /api/auth/reset-password mot de passe trop court → 400" 400 "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/api/auth/reset-password" -H "Content-Type: application/json" -d '{"token":"0000000000000000000000000000000000000000000000000000000000000000","password":"court"}')"
if [ -z "${SMOKE_API_ONLY:-}" ]; then
  check "GET /dashboard/forgot-password sans session" 200 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/dashboard/forgot-password")"
  check "GET /dashboard/reset-password sans session" 200 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/dashboard/reset-password?token=abc")"
fi

# ───────────────────── Endpoints dashboard (session admin) ─────────────────────

for path in circuits destinations categories testimonials services blog blog-categories bookings contact-requests settings stats media users; do
  check "GET /api/dashboard/$path (admin)" 200 "$(curl -s -b "$ADMIN_JAR" -o /dev/null -w '%{http_code}' "$BASE_URL/api/dashboard/$path")"
done
check "GET /api/dashboard/console (admin)" 200 "$(curl -s -b "$ADMIN_JAR" -o /dev/null -w '%{http_code}' "$BASE_URL/api/dashboard/console")"
# (POST /api/dashboard/publish retiré volontairement : plus de bouton
# « Publier » dans le dashboard — le frontend est redéployé à chaque push.)

if [ -n "$BOOKING_ID" ]; then
  check "PATCH /api/dashboard/bookings/[id]/status" 200 "$(curl -s -b "$ADMIN_JAR" -o /dev/null -w '%{http_code}' -X PATCH "$BASE_URL/api/dashboard/bookings/$BOOKING_ID/status" -H "Content-Type: application/json" -d '{"status":"confirmed"}')"
fi
if [ -n "$CONTACT_ID" ]; then
  check "PATCH /api/dashboard/contact-requests/[id]/status" 200 "$(curl -s -b "$ADMIN_JAR" -o /dev/null -w '%{http_code}' -X PATCH "$BASE_URL/api/dashboard/contact-requests/$CONTACT_ID/status" -H "Content-Type: application/json" -d '{"status":"answered"}')"
  # Réponse email depuis le dashboard : 200 si Resend envoie, 502 si l'envoi
  # échoue côté fournisseur, 503 si le service n'est pas configuré — dans les
  # trois cas l'endpoint a bien répondu (la livraison réelle dépend de la
  # configuration Resend, hors contrat API).
  REPLY_CODE=$(curl -s -b "$ADMIN_JAR" -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/api/dashboard/contact-requests/$CONTACT_ID/reply" -H "Content-Type: application/json" -d '{"message":"Merci pour votre message, nous revenons vers vous très vite."}')
  if [ "$REPLY_CODE" = "200" ] || [ "$REPLY_CODE" = "502" ] || [ "$REPLY_CODE" = "503" ]; then
    PASS=$((PASS + 1)); printf "✓ POST /api/dashboard/contact-requests/[id]/reply (%s)\n" "$REPLY_CODE"
  else
    FAIL=$((FAIL + 1)); printf "✗ POST /api/dashboard/contact-requests/[id]/reply (attendu 200/502/503, obtenu %s)\n" "$REPLY_CODE" >&2
  fi
fi

# ───────────────────── Rôles : éditeur vs admin ─────────────────────

if [ -n "$EDITOR_EMAIL" ] && [ -n "$EDITOR_PASSWORD" ]; then
  EDITOR_LOGIN_JSON=$(curl -s -c "$EDITOR_JAR" -X POST "$BASE_URL/api/auth/login" -H "Content-Type: application/json" -d "{\"email\":\"$EDITOR_EMAIL\",\"password\":\"$EDITOR_PASSWORD\"}")
  check_json "POST /api/auth/login (éditeur)" "editor" "$EDITOR_LOGIN_JSON" "d['user']['role']"

  check "GET /api/dashboard/circuits (éditeur)" 200 "$(curl -s -b "$EDITOR_JAR" -o /dev/null -w '%{http_code}' "$BASE_URL/api/dashboard/circuits")"
  check "GET /api/dashboard/users (éditeur) → 403" 403 "$(curl -s -b "$EDITOR_JAR" -o /dev/null -w '%{http_code}' "$BASE_URL/api/dashboard/users")"
  if [ -z "${SMOKE_API_ONLY:-}" ]; then
    check "GET /dashboard/users (éditeur) → redirection" 307 "$(curl -s -b "$EDITOR_JAR" -o /dev/null -w '%{http_code}' "$BASE_URL/dashboard/users")"
  fi
else
  echo "⚠ EDITOR_EMAIL/EDITOR_PASSWORD absents du .env : checks éditeur ignorés" >&2
fi

# L'admin crée un compte d'un autre rôle, le modifie puis le supprime.
SMOKE_USER_EMAIL="smoke-$(date +%s)@wondertoursandservices.com"
USER_JSON=$(curl -s -b "$ADMIN_JAR" -X POST "$BASE_URL/api/dashboard/users" -H "Content-Type: application/json" \
  -d "{\"email\":\"$SMOKE_USER_EMAIL\",\"password\":\"motdepasse123\",\"firstName\":\"Smoke\",\"lastName\":\"Test\",\"role\":\"viewer\"}")
check_json "POST /api/dashboard/users (admin crée un lecteur)" "viewer" "$USER_JSON" "d['role']"
USER_ID=$(echo "$USER_JSON" | python3 -c "import json,sys; print(json.load(sys.stdin)['id'])" 2>/dev/null || echo "")
if [ -n "$USER_ID" ]; then
  check "PATCH /api/dashboard/users/[id] (changement de rôle)" 200 "$(curl -s -b "$ADMIN_JAR" -o /dev/null -w '%{http_code}' -X PATCH "$BASE_URL/api/dashboard/users/$USER_ID" -H "Content-Type: application/json" -d '{"role":"editor"}')"
  check "DELETE /api/dashboard/users/[id]" 200 "$(curl -s -b "$ADMIN_JAR" -o /dev/null -w '%{http_code}' -X DELETE "$BASE_URL/api/dashboard/users/$USER_ID")"
else
  check "POST /api/dashboard/users → id récupéré" 1 0
fi

# Déconnexion : le cookie est invalidé côté serveur.
curl -s -c "$LOGOUT_JAR" -o /dev/null -X POST "$BASE_URL/api/auth/login" -H "Content-Type: application/json" -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}"
check "POST /api/auth/logout" 200 "$(curl -s -b "$LOGOUT_JAR" -c "$LOGOUT_JAR" -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/api/auth/logout")"
check "GET /api/dashboard/users après logout" 401 "$(curl -s -b "$LOGOUT_JAR" -o /dev/null -w '%{http_code}' "$BASE_URL/api/dashboard/users")"

# ───────────────────── Bilan ─────────────────────

echo ""
if [ "$FAIL" -eq 0 ]; then
  printf "✅ %d vérifications OK, 0 échec\n" "$PASS"
  exit 0
else
  printf "❌ %d OK, %d échec(s)\n" "$PASS" "$FAIL" >&2
  exit 1
fi

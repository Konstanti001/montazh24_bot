#!/usr/bin/env bash
# One-command setup + deploy to Cloudflare. Safe to run again: every step checks what already exists.
# Needs env: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, TELEGRAM_BOT_TOKEN, R2_ACCESS_KEY_ID,
#            R2_SECRET_ACCESS_KEY, STT_API_KEY; optional: ANTHROPIC_API_KEY, ADMIN_IDS, STT_PROVIDER.
set -euo pipefail
cd "$(dirname "$0")/../apps/worker"

need() { if [ -z "${!1:-}" ]; then echo "::error::Не задан секрет $1 (Settings → Secrets and variables → Actions)"; exit 1; fi; }
for v in CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID TELEGRAM_BOT_TOKEN R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY STT_API_KEY; do need "$v"; done

WR="npx --no-install wrangler"
CF_API="https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}"
cf() { curl -fsS -H "Authorization: Bearer ${CLOUDFLARE_API_TOKEN}" "$@"; }

echo "== D1 database"
DB_ID=$($WR d1 list --json | jq -r '.[] | select(.name=="montazher") | (.uuid // .id)')
if [ -z "$DB_ID" ]; then
  $WR d1 create montazher >/dev/null
  DB_ID=$($WR d1 list --json | jq -r '.[] | select(.name=="montazher") | (.uuid // .id)')
fi
echo "database_id=$DB_ID"

echo "== R2 bucket and queues"
cf "$CF_API/r2/buckets/montazher-media" >/dev/null 2>&1 || $WR r2 bucket create montazher-media
for q in montazher-render montazher-render-dlq; do
  $WR queues info "$q" >/dev/null 2>&1 || $WR queues create "$q"
done

echo "== workers.dev address"
SUB=$(cf "$CF_API/workers/subdomain" | jq -r '.result.subdomain // empty')
if [ -z "$SUB" ]; then echo "::error::У аккаунта нет поддомена workers.dev. Откройте Workers & Pages в панели Cloudflare один раз, чтобы он создался."; exit 1; fi
PUBLIC_URL="https://ai-montazher.${SUB}.workers.dev"
echo "PUBLIC_URL=$PUBLIC_URL"

sed -i "s#REPLACE_WITH_D1_ID#${DB_ID}#; s#https://REPLACE.workers.dev#${PUBLIC_URL}#" wrangler.jsonc
sed -i "s#https://REPLACE.workers.dev#${PUBLIC_URL}#" r2-cors.json

echo "== database tables"
$WR d1 migrations apply montazher --remote

echo "== deploy (builds the FFmpeg container with Docker)"
$WR deploy

echo "== secrets"
# Two internal secrets are derived from the API token, so they stay the same on every deploy.
derive() { printf '%s' "$1:${CLOUDFLARE_API_TOKEN}" | sha256sum | cut -c1-48; }
export TELEGRAM_WEBHOOK_SECRET=$(derive webhook)
export INTERNAL_SECRET=$(derive internal)
export R2_ACCOUNT_ID="$CLOUDFLARE_ACCOUNT_ID"
# Admins get unlimited renders, the admin panel and trial sections («Текст в Reels»).
# If the ADMIN_IDS secret is not set, admins are the first person who ever pressed
# /start (the owner) plus the first two people who made a video before ADMINS_CUTOFF.
# The cutoff freezes the list: before it, a new user's first video could fill a
# free admin slot on the next deploy and get unlimited renders (2026-11-30).
ADMINS_CUTOFF=1795977180000 # 2026-11-29 18:33 UTC, when the bot had 2 admins
q() { $WR d1 execute montazher --remote --json --command "$1" 2>/dev/null | jq -r '.[0].results[].id' || true; }
# The owner of sections open only to Mi (the tafsir library, quotes) is written into the code (OWNER_TG_ID, Mi
# 2026-12-19); the optional OWNER_ID secret may name one more account. The first /start is NOT Mi's account.
# "none" (not empty) overwrites the first-/start id an earlier deploy put into the Worker's secrets.
OWNER_ID=$(printf '%s' "${OWNER_ID:-}" | tr -cd '0-9')
OWNER_ID=${OWNER_ID:-none}
export OWNER_ID
if [ -z "${ADMIN_IDS:-}" ]; then
  ADMIN_IDS=$( { q "SELECT id FROM users ORDER BY created_at LIMIT 1"; \
                 q "SELECT user_id AS id FROM jobs GROUP BY user_id HAVING MIN(created_at) < $ADMINS_CUTOFF ORDER BY MIN(created_at) LIMIT 2"; } \
               | { grep -E "^[0-9]+$" || true; } | sort -u | paste -sd, - )
fi
export ADMIN_IDS
# Only the count goes to the log: the repository is public, so ids stay out of it.
echo "admins: $(printf '%s' "${ADMIN_IDS:-}" | tr ',' '\n' | grep -c . || true)"
node -e '
  const names = ["TELEGRAM_BOT_TOKEN","TELEGRAM_WEBHOOK_SECRET","INTERNAL_SECRET","R2_ACCOUNT_ID","R2_ACCESS_KEY_ID","R2_SECRET_ACCESS_KEY","STT_API_KEY","ANTHROPIC_API_KEY","ADMIN_IDS","OWNER_ID","PIXABAY_API_KEY","PEXELS_API_KEY","OPENAI_API_KEY","ELEVENLABS_API_KEY","ELEVEN_VOICES","GEMINI_API_KEY","GEMINI_TTS_MODEL","GOOGLE_TTS_API_KEY","TEXT_REELS","QURAN_REELS","TAFSIR_QUOTES","TAFSIR_LIB","QF_CLIENT_ID","QF_CLIENT_SECRET","FREESOUND_API_KEY","PUBLISH","GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET","PINTEREST_APP_SECRET","INSTAGRAM_APP_SECRET","YOUTUBE_API_KEY"];
  const out = {}; for (const n of names) if (process.env[n]) out[n] = process.env[n];
  require("fs").writeFileSync("/tmp/secrets.json", JSON.stringify(out), { mode: 0o600 });'
$WR secret bulk /tmp/secrets.json
rm -f /tmp/secrets.json

echo "== R2 CORS (lets the Mini App upload videos straight to storage)"
$WR r2 bucket cors set montazher-media --file r2-cors.json || echo "::warning::CORS не установился, загрузка из Mini App может не работать"

echo "== Telegram: webhook and menu button"
TG="https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}"
# Telegram sometimes answers 502 for a while. The code is already live at this point and the webhook from the
# previous deploy keeps working, so a Telegram hiccup only warns: it must not mark the deploy failed (no rollback tag).
tg() {
  local what="$1"; shift
  curl -fsS --retry 4 --retry-all-errors --retry-delay 5 --max-time 30 "$@" >/dev/null \
    || echo "::warning::Telegram не ответил на $what. Бот работает по прежним настройкам; при необходимости перезапустите выпуск."
}
tg setWebhook "$TG/setWebhook" --data-urlencode "url=${PUBLIC_URL}/tg/webhook" \
  --data-urlencode "secret_token=${TELEGRAM_WEBHOOK_SECRET}" \
  --data-urlencode 'allowed_updates=["message","callback_query"]'
tg setChatMenuButton "$TG/setChatMenuButton" -H 'Content-Type: application/json' \
  -d "{\"menu_button\":{\"type\":\"web_app\",\"text\":\"Монтажёр\",\"web_app\":{\"url\":\"${PUBLIC_URL}/app/\"}}}"
tg setMyCommands "$TG/setMyCommands" -H 'Content-Type: application/json' \
  -d '{"commands":[{"command":"start","description":"Начать"},{"command":"balance","description":"Сколько роликов осталось"}]}'
# Окно «Что умеет этот бот?» под картинкой (Mi 2026-12-25). Картинку ставит только владелец в BotFather, текст её не трогает.
tg setMyDescription "$TG/setMyDescription" --data-urlencode "description=$(cat ../../scripts/bot-description.txt)"

# Публикация в соцсети: адреса, которые владелец вписывает в Google Cloud, Pinterest и Meta (redirect URI).
echo "OAuth redirect: ${PUBLIC_URL}/oauth/youtube/callback ${PUBLIC_URL}/oauth/pinterest/callback ${PUBLIC_URL}/oauth/instagram/callback  privacy: ${PUBLIC_URL}/privacy/"
echo "Готово: $PUBLIC_URL"
echo "### ✅ Готово. Откройте бота в Telegram и нажмите /start. Адрес сервиса: $PUBLIC_URL" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
{ echo ""; echo "Для YouTube, Pinterest и Instagram (redirect URI): \`${PUBLIC_URL}/oauth/youtube/callback\`, \`${PUBLIC_URL}/oauth/pinterest/callback\`, \`${PUBLIC_URL}/oauth/instagram/callback\`. Политика конфиденциальности: ${PUBLIC_URL}/privacy/"; } >> "${GITHUB_STEP_SUMMARY:-/dev/null}"

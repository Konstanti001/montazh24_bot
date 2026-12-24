#!/usr/bin/env bash
# Выпуск воркера канала о вайб-кодинге (apps/news). Можно запускать повторно: каждый шаг проверяет, что уже есть.
# Нужны: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID. По желанию: ANTHROPIC_API_KEY.
# Посты отправляет бот сайта Mi: воркер lichnyi-brend с входом Kanal должен быть уже выложен, иначе выпуск не пройдёт.
# Репозиторий открытый: ключи и номера в журнал не пишем.
set -euo pipefail
cd "$(dirname "$0")/../apps/news"
for v in CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID; do
  if [ -z "${!v:-}" ]; then echo "::error::Не задан секрет $v (Settings → Secrets and variables → Actions)"; exit 1; fi
done

WR="npx --no-install wrangler"
NAME=news-kanal

echo "== D1"
db_id() { $WR d1 list --json | jq -r --arg n "$NAME" '.[] | select(.name==$n) | (.uuid // .id)'; }
DB_ID=$(db_id)
if [ -z "$DB_ID" ]; then $WR d1 create "$NAME" >/dev/null; DB_ID=$(db_id); fi

SUB=$(curl -fsS -H "Authorization: Bearer ${CLOUDFLARE_API_TOKEN}" "https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/workers/subdomain" | jq -r '.result.subdomain // empty')
if [ -z "$SUB" ]; then echo "::error::У аккаунта нет поддомена workers.dev"; exit 1; fi
PUBLIC_URL="https://${NAME}.${SUB}.workers.dev"
sed -i "s#REPLACE_WITH_D1_ID#${DB_ID}#; s#https://REPLACE.workers.dev#${PUBLIC_URL}#" wrangler.jsonc

echo "== очередь правок"
$WR queues info news-kanal-edits >/dev/null 2>&1 || $WR queues create news-kanal-edits

echo "== таблицы"
$WR d1 migrations apply "$NAME" --remote

echo "== выпуск"
$WR deploy

echo "== картинка к посту рисуется"
for i in 1 2 3 4 5 6; do
  TYPE=$(curl -sS -o /tmp/card.png -w '%{http_code} %{content_type} %{size_download}' "$PUBLIC_URL/card/sample.png" || true)
  case "$TYPE" in "200 image/png "*) echo "$TYPE"; break ;; esac
  if [ "$i" = 6 ]; then echo "::error::Картинка не рисуется: $TYPE. Посты уйдут обычным текстом."; exit 1; fi
  sleep 10
done

echo "== ключ нейросети"
if [ -n "${ANTHROPIC_API_KEY:-}" ]; then printf '%s' "$ANTHROPIC_API_KEY" | $WR secret put ANTHROPIC_API_KEY; else echo "::notice::Нет ANTHROPIC_API_KEY: посты писать и править некому."; fi
echo "### Канал: $PUBLIC_URL" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"

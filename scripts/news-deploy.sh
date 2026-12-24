#!/usr/bin/env bash
# Выпуск воркера канала о вайб-кодинге (apps/news). Можно запускать повторно: каждый шаг проверяет, что уже есть.
# Нужны: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID. По желанию: NEWS_BOT_TOKEN (бот канала), ANTHROPIC_API_KEY.
# Репозиторий открытый: ключи и номера в журнал не пишем.
set -euo pipefail
cd "$(dirname "$0")/../apps/news"
for v in CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID; do
  if [ -z "${!v:-}" ]; then echo "::error::Не задан секрет $v (Settings → Secrets and variables → Actions)"; exit 1; fi
done
# У канала свой бот. Ключ бота «ИИ-монтажёр» здесь сменил бы ему кнопку меню.
if [ -n "${NEWS_BOT_TOKEN:-}" ] && [ "${NEWS_BOT_TOKEN:-}" = "${TELEGRAM_BOT_TOKEN:-}" ]; then
  echo "::error::NEWS_BOT_TOKEN совпадает с ключом бота «ИИ-монтажёр». Нужен отдельный бот."; exit 1
fi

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

echo "== таблицы"
$WR d1 migrations apply "$NAME" --remote

echo "== выпуск"
$WR deploy

echo "== секреты"
SECRETS=$(mktemp); trap 'rm -f "$SECRETS"' EXIT
node -e '
  const out = {}; for (const n of ["NEWS_BOT_TOKEN", "ANTHROPIC_API_KEY"]) if (process.env[n]) out[n] = process.env[n];
  require("fs").writeFileSync(process.argv[1], JSON.stringify(out), { mode: 0o600 }); console.log("ключей: " + Object.keys(out).length + " из 2");' "$SECRETS"
if [ "$(cat "$SECRETS")" != "{}" ]; then $WR secret bulk "$SECRETS"; fi

if [ -n "${NEWS_BOT_TOKEN:-}" ]; then
  echo "== кнопка меню бота"
  # Telegram иногда отвечает 502: код уже работает, поэтому только предупреждаем.
  curl -fsS --retry 4 --retry-all-errors --retry-delay 5 --max-time 30 "https://api.telegram.org/bot${NEWS_BOT_TOKEN}/setChatMenuButton" -H 'Content-Type: application/json' \
    -d "{\"menu_button\":{\"type\":\"web_app\",\"text\":\"Посты\",\"web_app\":{\"url\":\"${PUBLIC_URL}/\"}}}" >/dev/null \
    || echo "::warning::Telegram не поставил кнопку меню. Перезапустите выпуск."
else
  echo "::notice::NEWS_BOT_TOKEN ещё не задан: программа выпущена, но ждёт бота канала."
fi
echo "### Канал: $PUBLIC_URL" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"

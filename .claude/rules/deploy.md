---
paths:
  - ".github/workflows/**"
  - "scripts/cf-deploy.sh"
  - "scripts/bot-description.txt"
  - "apps/worker/wrangler.jsonc"
  - "apps/worker/r2-cors.json"
  - "apps/worker/src/env.ts"
  - "media-engine/Dockerfile"
---

# Выпуск, секреты и откат

- Выпуск: GitHub Actions «Deploy to Cloudflare» (`deploy.yml` → `scripts/cf-deploy.sh`), запускается
  пушем в `main` и вручную. Скрипт сам создаёт D1, R2, очереди, таблицы, ставит секреты, CORS,
  вебхук и кнопку Mini App; запускать можно сколько угодно раз. Перед выпуском идёт `npm test`.
- У владельца Cloudflare Workers Paid. Контейнер `standard-4` (4 vCPU, 12 ГБ, решение Mi 2026-12-13, раньше
  `standard-3`: 2 vCPU, 8 ГБ). Своя конфигурация возможна
  (`instance_type: { vcpu, memory_mib, disk_mb }`), но Cloudflare требует не меньше 3 ГБ на каждое ядро:
  4 ядра и 4 ГБ выпуск отклонил (2026-12-13).
- Секреты в GitHub: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
  `R2_SECRET_ACCESS_KEY`, `TELEGRAM_BOT_TOKEN`, `STT_API_KEY` (Deepgram), `ANTHROPIC_API_KEY`,
  `PIXABAY_API_KEY`, `PEXELS_API_KEY`, `OPENAI_API_KEY`, `ELEVENLABS_API_KEY`, `ELEVEN_VOICES` (`all` открывает голоса ElevenLabs всем, пусто = админам), `GEMINI_API_KEY`, по желанию
  `GEMINI_TTS_MODEL`, `GOOGLE_TTS_API_KEY`, `TEXT_REELS`, `QURAN_REELS`, `TAFSIR_QUOTES` (цитаты из тафсиров: пусто = только владелец), `QF_CLIENT_ID`, `QF_CLIENT_SECRET`, `FREESOUND_API_KEY`, `ADMIN_IDS`, `OWNER_ID` (Telegram id Mi), `TAFSIR_LIB` (библиотека тафсиров: пусто — только владелец, `admins`, `all`), публикация: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
  `INSTAGRAM_APP_SECRET`, `PINTEREST_APP_SECRET`, `PUBLISH` (см. `publish.md`), `YOUTUBE_API_KEY` (отчёт «Что залетает», см. `publish.md`). Новый секрет добавляем и в `deploy.yml`, и в список
  `names` в `cf-deploy.sh`, и в `env.ts`. После того как владелец добавил секрет, перезапускаем выпуск.
- Владелец для разделов «только Mi» (`tafsirLib`, `quotesAllowed`) вшит в код: `OWNER_TG_ID` в `lib/db.ts` (решение Mi
  2026-12-19: «чтобы мой аккаунт был прям вшит в код», секреты заводить ему сложно). Первый /start — НЕ аккаунт Mi, его
  владельцем не считаем; первый id в `ADMIN_IDS` тоже (список отсортирован). Необязательный секрет `OWNER_ID` добавляет
  ещё один аккаунт (без него `cf-deploy.sh` кладёт `none`). Другим аккаунтам доступ даёт админ в админке.
- Теги и откат: каждый успешный выпуск получает тег `deploy-ГГГГММДД-ЧЧММСС`; первый запуск пометил
  и прежний `main` (`deploy-20261129-075417` = до моушна). Ручной `rollback.yml` берёт число шагов
  назад или точный тег, `main` не меняется. Пуш тегов из облачной сессии запрещён прокси, теги ставит Actions.
- Админы считаются при каждом выпуске, см. `admin.md`.
- Шаг Telegram (вебхук, кнопка, команды) в конце выпуска повторяется и при отказе только предупреждает:
  код к этому моменту уже выложен, а 502 от Telegram 2026-12-13 валил 4 выпуска подряд и они оставались без тега.
- Текст окна «Что умеет этот бот?» (под картинкой, до первого /start) лежит в `scripts/bot-description.txt` и ставится при
  каждом выпуске: правка в BotFather продержится только до следующего. Предел Telegram 512 знаков. Слова продиктовал Mi
  2026-12-25, зная, что публикация в соцсети пока открыта не всем (`publish.md`). Картинку над текстом меняет владелец в BotFather.
- Выпуск перезапускает контейнер: сборка, шедшая в эту минуту, обрывается с `code 255`
  (FFmpeg получил сигнал остановки). Такую сборку Worker сам ставит в очередь ещё раз через минуту, но только
  один раз (решение Mi 2026-12-13, столбец `jobs.restarts`, `shouldRestartJob`): второй обрыв показывает ошибку.
- Контейнер сам выключается через 10 с после своей сборки (`media-engine/src/server.ts`, у каждой задачи свой
  контейнер), потому что память оплачивается всё время работы. `sleepAfter = "5m"` остаётся запасным.
  Замер времени и памяти на 2 и 4 ядрах: `taskset -c 0-1 node media-engine/test/bench-cores.ts` (2026-12-13:
  ролик Корана 30 с берёт до 0,8 ГБ, на 4 ядрах в 1,8 раза быстрее).
- В образе контейнера есть разметка своих чтецов (2026-12-15): отдельный venv `/opt/align` (torch только CPU с
  download.pytorch.org, transformers) и модель с Hugging Face (`media-engine/align/fetch_model.py`), около 2 ГБ слоя.
  У Worker второй cron `*/10 * * * *`: двигает очередь нарезки сур.

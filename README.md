# ИИ-монтажёр

Сервис, который сам монтирует короткие вертикальные ролики (Reels, Shorts, TikTok).
Человек загружает видео через Telegram-бота или Mini App, выбирает стиль и получает готовый ролик:
без пауз, с субтитрами, где подсвечивается произносимое слово, с наездами камеры, музыкой и логотипом.

## Из чего состоит

```
apps/worker/            Cloudflare Worker (TypeScript, Hono)
  src/bot/              Telegram-бот: /start, приём видео, выбор стиля, быстрые правки, правки словами
  src/api/              API для Mini App (проверка initData Telegram)
  src/lib/jobs.ts       задачи на монтаж: лимиты, очередь, запуск контейнера, приём результата
  src/lib/llm.ts        Claude: правка стиля по тексту и создание стиля по описанию
  src/factory/          «Контент-завод»: циклы Коран-рилсов (отдельный модуль, остальной код берёт через bridge.ts)
  src/lib/tafsir-library.ts  «Библиотека тафсиров»: база мест с темами и поиском без нейросети (страница public/app/library/)
  src/factory/library-post.ts  «В ролик»: место библиотеки становится постом ленты «Из библиотеки»
  src/container.ts      Durable Object, который управляет контейнером монтажа
  public/app/           Telegram Mini App (обычный HTML/JS, без сборки)
  migrations/           схема базы D1
apps/news/              отдельный воркер канала Mi о вайб-кодинге: новости, посты, страница проверки
media-engine/           контейнер монтажа (Docker): FFmpeg + Node.js
  src/pipeline.ts       паузы, кадр 9:16, зум, субтитры, логотип, громкость, музыка с приглушением под голос
  src/ass.ts            субтитры в формате ASS с подсветкой активного слова
  src/stt.ts            распознавание речи: Deepgram (nova-3) или OpenAI (whisper-1)
  fonts/                шрифты с кириллицей (лицензия OFL)
packages/shared/        общая схема «брендбука» (стиля), готовые стили, быстрые правки
data/tafsir-read/       вычитанные места тафсиров: перевод и короткая фраза; scripts/tafsir-read.ts собирает их в packages/shared
```

Как проходит один ролик:

1. Пользователь загружает видео. Из Mini App файл идёт напрямую в R2 по подписанной ссылке (до 1 ГБ). Через бота можно прислать файл до 20 МБ: это ограничение Telegram.
2. Worker проверяет лимит пользователя в D1, списывает один ролик и ставит задачу в очередь.
3. Обработчик очереди запускает контейнер и передаёт ему подписанные ссылки на исходник, музыку и логотип, а также стиль.
4. Контейнер распознаёт речь, вырезает паузы, монтирует, загружает MP4 в R2 и сообщает Worker о каждом шаге.
5. Worker отправляет ролик в Telegram (до 50 МБ файлом, больше ссылкой) с кнопками быстрых правок.
6. Правки кнопкой или словами («сделай субтитры красными») пересобирают ролик. Для этого используется сохранённая расшифровка, поэтому речь второй раз не распознаётся. На один проект даётся 3 бесплатные правки.

Если монтаж не удался, ролик возвращается пользователю на баланс.

## Безопасность

- Стиль проходит строгую проверку по схеме (`packages/shared/src/brandbook.ts`). Каждое поле ограничено диапазоном или списком значений.
- FFmpeg запускается без shell, с массивом аргументов. В фильтры попадают только числа и значения из списков. Текст пользователя (заголовок и слова речи) попадает только в .ass-файл, после очистки от разметки.
- Файлы каждого пользователя лежат в R2 под `users/<telegram id>/`, а API проверяет владельца у каждого проекта, стиля и задачи.
- Mini App проверяет подпись initData от Telegram. Вебхук бота проверяет секрет. Сообщения от контейнера проверяются HMAC-токеном, отдельным для каждой задачи.

## Запуск через GitHub (проще всего)

Деплой делает GitHub Actions (`.github/workflows/deploy.yml` → `scripts/cf-deploy.sh`), поэтому Docker на своём компьютере не нужен.
Скрипт сам создаёт базу D1, бакет R2, очереди, таблицы, задеплоит Worker с контейнером, сохранит секреты, настроит CORS,
подключит вебхук бота и кнопку Mini App. Запускать можно сколько угодно раз.

Добавьте в репозиторий (Settings → Secrets and variables → Actions) секреты:
`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `TELEGRAM_BOT_TOKEN`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`,
`STT_API_KEY` и (по желанию) `ANTHROPIC_API_KEY`. Затем: Actions → Deploy to Cloudflare → Run workflow.

## Запуск вручную: пошагово

Что понадобится:
- аккаунт Cloudflare с планом Workers Paid ($5 в месяц, без него не работают Containers);
- Node.js 22 и Docker (Docker нужен только на компьютере, с которого делаете деплой: на нём собирается образ контейнера);
- бот от [@BotFather](https://t.me/BotFather) и его токен;
- ключ [Deepgram](https://deepgram.com) (или OpenAI) для распознавания речи;
- ключ [Anthropic API](https://console.anthropic.com) для правок словами.

```bash
npm install
cd apps/worker
npx wrangler login
```

**1. База данных D1**
```bash
npx wrangler d1 create montazher
# вставьте полученный database_id в wrangler.jsonc
npx wrangler d1 migrations apply montazher --remote
```

**2. Хранилище R2 и очереди**
```bash
npx wrangler r2 bucket create montazher-media
npx wrangler queues create montazher-render
npx wrangler queues create montazher-render-dlq
```
В панели Cloudflare откройте R2 → Manage API tokens и создайте токен с правами Object Read & Write на бакет `montazher-media`.
Запишите Access Key ID, Secret Access Key и Account ID.

**3. Музыка.** Загрузите треки, на которые у вас есть лицензия, с такими именами:
```bash
npx wrangler r2 object put montazher-media/music/lofi-01.mp3 --file ./lofi.mp3 --remote
# также upbeat-01.mp3, cinematic-01.mp3, corporate-01.mp3
```
Если трека нет, ролик собирается без музыки.

**4. Секреты**
```bash
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET   # любая длинная случайная строка
npx wrangler secret put INTERNAL_SECRET           # другая длинная случайная строка
npx wrangler secret put R2_ACCOUNT_ID
npx wrangler secret put R2_ACCESS_KEY_ID
npx wrangler secret put R2_SECRET_ACCESS_KEY
npx wrangler secret put STT_API_KEY               # ключ Deepgram (или OpenAI, тогда STT_PROVIDER=openai)
npx wrangler secret put ANTHROPIC_API_KEY
```

**5. Деплой** (Docker должен быть запущен)
```bash
npx wrangler deploy
```
Wrangler покажет адрес вида `https://ai-montazher.<имя>.workers.dev`. Впишите его:
- в `PUBLIC_URL` в `wrangler.jsonc`;
- в `origins` в `r2-cors.json`.

Затем:
```bash
npx wrangler r2 bucket cors set montazher-media --file r2-cors.json
npx wrangler deploy
```

**6. Подключить бота**
```bash
curl "https://api.telegram.org/bot<ТОКЕН>/setWebhook" \
  -d "url=https://ai-montazher.<имя>.workers.dev/tg/webhook" \
  -d "secret_token=<TELEGRAM_WEBHOOK_SECRET>" \
  -d 'allowed_updates=["message","callback_query"]'
```
Напишите боту `/start`. Кнопка «Открыть монтажёр» откроет Mini App. В @BotFather можно также задать кнопку меню (`/setmenubutton`) с адресом `https://.../app/`.

**7. Выдать тариф вручную** (пока нет оплаты)
```bash
npx wrangler d1 execute montazher --remote --command \
  "UPDATE users SET plan='pro', plan_until=strftime('%s','now','+30 days')*1000, period_used=0, period_start=strftime('%s','now')*1000 WHERE id=<telegram id>"
```
Лимиты тарифов заданы в `apps/worker/src/lib/db.ts`: start = 20, pro = 100, business = 300 роликов в месяц. Новым пользователям даётся 3 пробных ролика (`FREE_TRIAL_RENDERS`).

## Проверка у себя

```bash
npm test                         # тесты схемы, монтажа (без видео) и проверки initData
cd media-engine && node test/e2e.ts   # настоящий монтаж тестового клипа через ffmpeg, кадры в test/out/
cd media-engine && node test/sync-e2e.ts   # после вырезки сотни пауз звук не уходит от картинки
node tests/stand/video.ts        # страница «Видео → Reels» в браузере: http://localhost:8768/app/
cd apps/worker && cp .dev.vars.example .dev.vars
npx wrangler d1 migrations apply montazher --local
npx wrangler dev --enable-containers=false   # бот, API и Mini App без контейнера
```
Для локального e2e нужен ffmpeg с libass, libx264 и loudnorm.

## Настройки

| Переменная | Что делает |
|---|---|
| `STT_PROVIDER` | `deepgram`, `openai` или `none` (без субтитров) |
| `CLAUDE_MODEL` | модель для правок словами, по умолчанию `claude-opus-5-5`. Можно поставить `claude-haiku-5-5`: так дешевле |
| `DEFAULT_LANGUAGE` | язык речи для распознавания, по умолчанию `ru` |
| `FREE_TRIAL_RENDERS` | сколько пробных роликов у нового пользователя |
| `instance_type` в `wrangler.jsonc` | размер контейнера, сейчас `standard-4` (4 vCPU, 12 ГБ) |

## Что ещё не сделано

- Оплата (Telegram Stars или карта). Поля `plan` и `credits` в базе для неё уже есть.
- Библиотека музыки: нужны лицензированные треки.
- Плавный наезд (`push`) на больших значениях может немного дрожать: так работает фильтр `zoompan`. Резкие наезды (`punch`) не дрожат.
- Нарезка длинного видео на несколько коротких. (Озвучка и перевод субтитров уже сделаны: PR #9, #10.)
- Проверка на настоящих роликах с речью и подбор стилей по результатам.

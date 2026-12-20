---
paths:
  - "apps/worker/src/lib/publish.ts"
  - "apps/worker/test/publish.test.ts"
  - "apps/worker/migrations/0022_publish.sql"
  - "apps/worker/public/privacy/**"
---

# Публикация в YouTube Shorts и Pinterest

Решение Mi 2026-12-15: готовый ролик можно сразу опубликовать в свой YouTube (Shorts) и Pinterest.
Instagram в коде нет (не делали).

## Как устроено

- Под готовым роликом в чате ряд кнопок «▶️ В YouTube» / «📌 В Pinterest» (`publishRow`, в `deliverResult`;
  у роликов Корана это единственный ряд). Видно админам; секрет `PUBLISH=all` открывает всем.
  Кнопка площадки появляется, только когда заданы её ключи.
- Первый раз бот присылает кнопку «🔑 Войти» (OAuth на сайте площадки, пароль нам не попадает). Состояние входа
  подписано HMAC (`INTERNAL_SECRET`) и живёт 30 минут. Вход возвращается на `/oauth/<youtube|pinterest>/callback`.
- Потом вопрос: YouTube «Открыто всем / По ссылке», Pinterest «Опубликовать / Другая доска». Нажатие ставит
  публикацию в общую очередь `montazher-render` сообщением `{ publishId }`; загрузка идёт из R2 потоком
  (`FixedLengthStream`), без чтения файла в память. Повторов нет (иначе ролик выйдет дважды): итог пишем в чат.
- Таблицы `social_accounts` (токены зашифрованы AES-GCM) и `publications` (draft → queued → uploading → done/error).
- `/accounts` в боте: что подключено, «Отключить» (Google ещё и отзывает доступ).
- Права: YouTube только `youtube.upload`; Pinterest `boards:read,boards:write,pins:read,pins:write,user_accounts:read`.
- Политика конфиденциальности для Google и Pinterest: `/privacy/` (статическая страница в `public/privacy/`).

## Правила площадок (проверено 2026-12-15)

- YouTube Data API v3: `videos.insert` теперь в отдельной квоте «Video Uploads»: 100 загрузок в день на проект.
  Shorts: вертикальное видео до 3 минут (`SHORTS_MAX_SEC`), длиннее выходит обычным видео.
- Google OAuth: приложение в статусе «Testing» выдаёт доступ только тестовым пользователям и на 7 дней. Поэтому
  в консоли жмём «Publish app» (In production): без проверки Google показывает «приложение не проверено» и
  пускает до 100 человек. Для всех пользователей нужна проверка приложения Google (видео, политика на своём домене).
- Pinterest: новое приложение получает Trial: писать можно только в песочницу (`PINTEREST_SANDBOX=1`, пины видны
  только владельцу). Для настоящих пинов нужен Standard access: заявка в кабинете с видео входа и публикации.
  Пин: `POST /media` → файл на S3 (`upload_parameters` + `file`) → ждём `succeeded` → `POST /pins` c `video_id`
  и `cover_image_key_frame_time` (секунды). Без выбранной доски создаём доску «ИИ-монтажёр».

## Секреты

`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `PINTEREST_APP_ID`, `PINTEREST_APP_SECRET`, по желанию
`PINTEREST_SANDBOX` (`1` пока Trial) и `PUBLISH` (`all`). Redirect URI:
`https://ai-montazher.myrsaljat.workers.dev/oauth/youtube/callback` и `.../oauth/pinterest/callback`.

## Отчёт «Что залетает» (Mi 2026-12-19)

- Для своих каналов Mi с Коран-рилсами: раз в неделю (понедельник 06:00 UTC, cron `0 6 * * 1` в `wrangler.jsonc`)
  бот присылает владельцу самые просматриваемые Shorts с Кораном за 7 дней: весь мир и по-русски, по просмотрам в день,
  суры и аяты, чтецы (с пометкой «нет в боте»), длина, темы в названиях. `/trends` присылает сразу (владелец и админы).
- Код: `packages/shared/src/yt-trends.ts` (разбор и текст), `apps/worker/src/lib/yt-trends.ts` (запросы). Открытый поиск
  YouTube Data API v3 по ключу `YOUTUBE_API_KEY` (если его нет, пробуется `GOOGLE_TTS_API_KEY`). Запросы в `TREND_QUERIES`:
  каждый поиск тратит дневной лимит Google (100 поисков в день), их 6 за отчёт. Instagram и TikTok так не отследить.


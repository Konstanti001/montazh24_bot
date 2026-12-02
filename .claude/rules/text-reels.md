---
paths:
  - "apps/worker/src/api/text-reels.ts"
  - "apps/worker/src/lib/textreels.ts"
  - "apps/worker/src/lib/textreel-dispatch.ts"
  - "apps/worker/public/app/text/**"
  - "media-engine/src/textreel.ts"
  - "media-engine/src/tts.ts"
  - "media-engine/test/textreel.test.ts"
  - "packages/shared/src/textreel.ts"
  - "packages/shared/src/textreel.test.ts"
  - "apps/worker/test/text-reels.test.ts"
---

# Ветка «Текст или аудио → Reels» («Текст в Reels»)

Построено 2026-11-30 (PR #23) как проба только для админов. Секрет `TEXT_REELS=all` открывает всем.

## Решения владельца (интервью из 16 вопросов, 2026-11-30)

- Языки ru/ar/en; арабские вставки читаются по-арабски.
- Режимы текста: «как есть» и «сократить по заданию» (Claude + задание пользователя; текст
  показываем на проверку до озвучки).
- Reels 15/30/60/90 с бесплатно, 120/180 с 💎; MP3 до 10 минут бесплатно. Платным считается всё,
  что стоит больше 1 цента за запуск (ElevenLabs, свой голос); сейчас только помечено, всё бесплатно.
- План 2026-12-02: ветка станет «Текст или аудио → Reels» с переключателем Текст | Своё аудио.
  Своё аудио пропускает TTS и идёт через распознавание, дальше общий путь. «Голосовое → Reels»
  входит сюда. Голоса можно добавлять и переименовывать (понятные имена, админ переименовывает и скрывает).

## Как устроено

- Отдельно от видео: `/api/text-reels` (`api/text-reels.ts`), страница `/app/text/` со своим JS,
  контейнер `POST /textreel` (`media-engine/src/textreel.ts`), запуск в `lib/textreel-dispatch.ts`;
  `jobs.text_spec`, `projects.kind='text'`, таблицы `text_media`, `voices` (миграция 0006).
  Бот `/text` открывает страницу; в основном приложении ссылка видна админам.
- Голоса: OpenAI gpt-4o-mini-tts, 13 голосов (СНИМАЕТСЯ 2027-01-06, используется и озвучкой
  перевода видео); Gemini, 30 голосов (`GEMINI_API_KEY`, Interactions API, модель
  gemini-3.8-flash-tts, замена через `GEMINI_TTS_MODEL`; запасной способ, если основной завис, PR #33);
  ElevenLabs, все голоса аккаунта через `/with-timestamps` (`ELEVENLABS_API_KEY`). Свой голос:
  голосовые сообщения боту → IVC `/v1/voices/add`; профессиональный PVC сделан «как получится», не проверен.
- Видео: голос → кадры (zoompan/flyin/fall, xfade) → собранный исходник загружается как исходник
  проекта → обычный `render()` со словами (субтитры = точный текст). Локально 19 с 9:16 собирается ~27 с на 4 ядрах.
- Музыка берётся из коллекции «Моя музыка» (PR #25, см. `projects-music.md`).
- Черновики (PR #28): «💾 Сохранить черновик» хранит всю форму в `projects.draft/draft_at`
  (миграция 0008) через `PUT /api/text-reels/draft`; фото сохраняются при загрузке. В «Мои проекты»
  черновик виден как «📝 Черновик», открывается `/app/text/?project=<id>`, очищается при рендере.
  Поля ввода 16px и `maximum-scale=1`, иначе iPhone приближает страницу.

Связанные правила: `subtitles-fonts.md`, `projects-music.md`, `billing.md`.

---
paths:
  - "packages/shared/src/fonts.ts"
  - "packages/shared/src/looks-firdaws.ts"
  - "apps/worker/src/lib/textstyle.ts"
  - "apps/worker/public/app/subsettings.js"
  - "media-engine/src/ass.ts"
  - "media-engine/fonts/**"
  - "apps/worker/migrations/0009_text_style.sql"
  - "apps/worker/migrations/0010_text_presets.sql"
---

# Субтитры, шрифты и «⚙️ Настройки субтитров»

## Решения владельца

- 2026-11-30: вариант А, отобранные шрифты Google, вшитые в рендер.
- Стиль текста сохраняется на пользователя (`users.text_style`, миграция 0009; `GET/PUT /api/text-style`)
  и применяется к каждому новому видео, «Текст в Reels» и выбору набора в боте. Правки словами
  в боте продолжают работать с брендбуком задачи.
- В сценариях пока нет выпадающего списка наборов стиля, только выбор расположения.
- 2026-12-02: стиль субтитров задаётся один раз в визуальном редакторе (перетащить, щипок, поворот,
  формат, цвета), сохраняется и дальше не мешает. Стили моушна — карточками со свайпом.
  Всё это живёт в разделе «Настройки» (см. `miniapp-ui.md`).

## Как устроено (PR #29, #30, #32)

- ASS `Encoding -1` чинит порядок арабских слов при подсветке активного слова (PR #29).
- `media-engine/fonts`: 21 шрифт OFL; переменные шрифты обрезаны до одной толщины
  (fonttools varLib.instancer). libass ищет по полному имени (например, "Manrope Bold").
- `packages/shared/src/fonts.ts`: `FONT_CATALOG` (k — множитель размера, чтобы размеры выглядели
  одинаково; css — em на единицу libass для превью; scripts), `SUBTITLE_LOOKS` (ru/en: youtube,
  tiktok, plate, cinema, poster, neon, bebas(en); ar: quran, naskh, kufi, ar-tiktok, ruqaa),
  `TextStyleSchema`, `TextFx`, стиль строки перевода.
- Если в шрифте нет букв, слово берёт запасной шрифт (арабский → arabicFont, кириллица/латиница → Montserrat).
- Отдельный лист «⚙️ Настройки субтитров» (`subsettings.js`), открывается шестерёнкой на главной
  и кнопкой «⚙️ Шрифты и вид субтитров» в сценариях. Вкладки «Шрифты» (основной язык ru/en/ar,
  карточки: база / 35 известных / 40 цветных образов из Firdaws Style Builder в `looks-firdaws.ts`,
  редакторы основной строки и перевода, «⭐ Мои стили» = `users.text_presets`, миграция 0010,
  `/api/text-presets`) и «Расположение» (`positionY` + `translation.place` below/above/top/center/bottom).
- По умолчанию YouTube, основная строка 0.72, перевод под ней. Превью шрифта: аят 2:152 (PR #31).

## Заметки по libass

- Мягкая тень при outline 0 требует прозрачной обводки 1px (`\bord1\3a&HFF&`), иначе буквы размываются.
- Поворот и 3D требуют `\org`; отрицательный `\fax` наклоняет вправо.

## На потом

Вариант Б — поиск по всем Google Fonts, В — загрузка своего шрифта. KFGQPC Uthmanic имеет свою
лицензию и не включён.

Связанные правила: `miniapp-ui.md`, `video-branch.md`, `text-reels.md`.

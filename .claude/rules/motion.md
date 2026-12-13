---
paths:
  - "media-engine/motion-templates/**"
  - "media-engine/src/motion.ts"
  - "media-engine/test/motion-e2e.ts"
  - "packages/shared/src/motion.ts"
  - "packages/shared/src/motion.test.ts"
  - "apps/worker/src/lib/ai-director.ts"
  - "apps/worker/migrations/0005_motion.sql"
---

# Моушн-графика (Remotion)

- Режим 1 «Говорящая голова + моушн-вставки» сделан и выпущен (PR #16, 2026-11-29). Режим 2
  (видео только из текста) не начат; владелец согласился делать по этапам.
- Remotion 4.0.539 закреплён точной версией. Шаблоны в `media-engine/motion-templates`
  (kineticTitle, statCounter, lowerThird, listReveal, comparisonSplit), собираются при сборке Docker.
  Chrome Headless Shell скачивается с remotion.media при сборке (в облачной сессии закрыто;
  локальные тесты: `MOTION_BROWSER=/opt/pw-browsers/chromium_headless_shell`).
- Сцены рендерятся в прозрачные PNG-последовательности, FFmpeg накладывает их. На PNG-входах нужен
  `-reinit_filter 0`: непрозрачные полноэкранные кадры идут как RGB, сбрасывают метки времени и обрезают видео.
- План сцен хранится в D1 `jobs.motion` (миграция 0005), его строит Claude в `ai-director.ts`;
  переиспользуется, если плотность и задание не менялись.
- Лицензия Remotion бесплатна для частных лиц и компаний до 3 человек.
- Контейнер 4 vCPU, 4 ГБ (с 2026-12-13, до того standard-3); графика добавляет ~40 с на ~25 с сцен на быстрой машине, на 2 vCPU дольше.
- План 2026-12-02: стиль моушна = шрифт + форма + появление поверх палитры, выбирается карточками
  в разделе «Настройки» (см. `miniapp-ui.md`).

Связанные правила: `video-branch.md`, `deploy.md` (откат).

-- Проекты-черновики и общая база (2026-12-11).
-- num: номер проекта у пользователя в своём разделе (Коран 001, 002…), выдаётся при первой сборке.
--      Проект раздела без номера и без версий — невидимый черновик, куда сохраняется всё, что человек делает.
-- state: что выбрано на странице и следы работы (прослушанные чтецы, пробы голоса), JSON.
ALTER TABLE projects ADD COLUMN num INTEGER;
ALTER TABLE projects ADD COLUMN state TEXT;
ALTER TABLE projects ADD COLUMN state_at INTEGER;

-- Уже собранные проекты Корана получают номера по порядку создания.
UPDATE projects SET num = (
  SELECT COUNT(*) FROM projects q
   WHERE q.user_id = projects.user_id AND q.kind = 'quran' AND q.created_at <= projects.created_at
     AND EXISTS (SELECT 1 FROM jobs j WHERE j.project_id = q.id)
) WHERE kind = 'quran' AND EXISTS (SELECT 1 FROM jobs j WHERE j.project_id = projects.id);

-- Как часто аяты открывают, слушают и собирают (для статистики популярности).
CREATE TABLE quran_ayah_stats (
  ayah TEXT PRIMARY KEY,                -- "2:255"
  opened INTEGER NOT NULL DEFAULT 0,
  listened INTEGER NOT NULL DEFAULT 0,
  built INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

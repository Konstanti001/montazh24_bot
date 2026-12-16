-- «Аяты по темам» (просьба Mi 2026-12-16). Коран разбит на 556 тем (руку, packages/shared/src/quran-themes.ts),
-- распознанные аяты сами получают тему. Админ может переименовать тему (quran_theme_names, правка поверх нашего
-- названия) и положить удачный вариант своей записи «В коллекцию»: это копия записи (файлы аятов, время слов, обложка)
-- под новым чтецом own.rec<id>, сама запись при новых настройках режется заново и копию не трогает.
CREATE TABLE IF NOT EXISTS quran_theme_names (
  n INTEGER PRIMARY KEY,             -- номер руку 1..556
  name TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS quran_collection (
  id TEXT PRIMARY KEY,
  reciter_id TEXT NOT NULL UNIQUE,   -- own.rec<id>: копия, читает только свои аяты
  rec_id TEXT,                       -- из какой записи (её могут удалить, копия остаётся)
  user_id INTEGER NOT NULL,          -- кто положил в коллекцию
  name_ru TEXT NOT NULL DEFAULT '',
  name_ar TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  ranges TEXT NOT NULL,              -- JSON: аяты записи
  themes TEXT NOT NULL,              -- JSON: номера тем, которых касаются аяты
  main_theme INTEGER NOT NULL,       -- тема, где больше всего аятов записи
  settings TEXT,                     -- JSON: с какими настройками нарезки сохранено
  cover_key TEXT,
  public INTEGER NOT NULL DEFAULT 0, -- «Показывать всем» (когда раздел откроется всем)
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS quran_collection_theme ON quran_collection (main_theme, created_at);
CREATE INDEX IF NOT EXISTS quran_collection_rec ON quran_collection (rec_id);

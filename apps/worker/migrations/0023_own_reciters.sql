-- «Свои чтецы» (Mi 2026-12-15): чтецы, которых загрузил админ файлами целых сур.
-- Файл суры лежит в R2 (quran-own/<id>/surah/), сервер размечает его по тексту и режет на аяты в общую базу.
CREATE TABLE IF NOT EXISTS own_reciters (
  id TEXT PRIMARY KEY,              -- own.<slug>
  name_ru TEXT NOT NULL,
  name_ar TEXT NOT NULL DEFAULT '',
  public INTEGER NOT NULL DEFAULT 0, -- 1: в «Кто читает» у всех; 0: только у админов
  created_by INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS own_reciter_surahs (
  reciter_id TEXT NOT NULL,
  surah INTEGER NOT NULL,
  src_key TEXT NOT NULL,
  file_name TEXT NOT NULL DEFAULT '',
  bytes INTEGER NOT NULL DEFAULT 0,
  upload_id TEXT,                   -- загрузка по частям ещё идёт
  status TEXT NOT NULL,             -- uploading | waiting | aligning | ready | error
  progress REAL NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  duration REAL,
  ayahs INTEGER,
  low_conf TEXT,                    -- JSON: аяты, где разметка не уверена
  error TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (reciter_id, surah)
);
CREATE INDEX IF NOT EXISTS own_reciter_surahs_status ON own_reciter_surahs (status, updated_at);

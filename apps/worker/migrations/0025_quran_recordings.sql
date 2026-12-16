-- «Своя запись» (Mi 2026-12-16): пользователь загружает запись аята или отрывка (неизвестный чтец или сам читает).
-- Сервер узнаёт суру и аяты по услышанным буквам, режет запись на аяты той же разметкой, что и «Свои чтецы», и запись
-- становится чтецом `own.rec<id>` только у этого пользователя: файлы аятов quran-cache/audio/<чтец>/<номер>.mp3,
-- время слов и разметка quran-own/<чтец>/... как у своих чтецов.
CREATE TABLE IF NOT EXISTS quran_recordings (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  reciter_id TEXT NOT NULL UNIQUE,   -- own.rec<id>
  name_ru TEXT NOT NULL DEFAULT '',
  name_ar TEXT NOT NULL DEFAULT '',
  src_key TEXT NOT NULL,
  file_name TEXT NOT NULL DEFAULT '',
  bytes INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,              -- uploading | finding | cutting | ready | empty | error
  progress REAL NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  run INTEGER NOT NULL DEFAULT 0,    -- номер запуска: вести от прежнего запуска не считаются
  found TEXT,                        -- JSON: отрывки, которые нашёл поиск
  ranges TEXT,                       -- JSON: аяты, на которые запись разрезана (или которые указал пользователь)
  keep_repeats INTEGER NOT NULL DEFAULT 0,
  duration REAL,
  low_conf TEXT,
  error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS quran_recordings_user ON quran_recordings (user_id, created_at);
CREATE INDEX IF NOT EXISTS quran_recordings_status ON quran_recordings (status, updated_at);

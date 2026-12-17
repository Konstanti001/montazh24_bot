-- «Своя запись» пачкой (Mi 2026-12-17): много файлов разом, повторы убираем, разбор идёт по одному в фоне, готовые
-- ждут проверки в списке «На проверку». Готовый разбор того же файла (по хэшу) получает и другой пользователь.
-- sha: SHA-256 файла (hex), считает страница; NULL — не считали (файл больше 100 МБ).
-- fp: звуковой отпечаток Chromaprint первых 3 минут (base64), чтобы узнать пережатую или обрезанную копию.
-- batch_id: пачка, с которой пришла запись (NULL — загружена одна); review = 1: ждёт проверки, в «Кто читает» её нет.
-- name_guess: имя чтеца из имени файла или папки, если в файле нет тега «исполнитель».
-- dup_of: своя запись, на которую эта похожа (те же аяты и тот же звук); reused_from: чтец, чьи услышанные буквы
-- (logp.npy) взяты для этого же файла, модель второй раз не запускается.
-- status получает новое значение 'queued': ждёт своей очереди на разбор.
ALTER TABLE quran_recordings ADD COLUMN sha TEXT;
ALTER TABLE quran_recordings ADD COLUMN fp TEXT;
ALTER TABLE quran_recordings ADD COLUMN batch_id TEXT;
ALTER TABLE quran_recordings ADD COLUMN review INTEGER NOT NULL DEFAULT 0;
ALTER TABLE quran_recordings ADD COLUMN name_guess TEXT NOT NULL DEFAULT '';
ALTER TABLE quran_recordings ADD COLUMN folder TEXT NOT NULL DEFAULT '';
ALTER TABLE quran_recordings ADD COLUMN dup_of TEXT;
ALTER TABLE quran_recordings ADD COLUMN reused_from TEXT;
CREATE INDEX IF NOT EXISTS quran_recordings_sha ON quran_recordings (sha);
-- Пачка: сколько выбрали и сколько убрали сразу (одинаковые файлы, уже загруженные раньше), для сводки.
CREATE TABLE IF NOT EXISTS quran_rec_batches (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  picked INTEGER NOT NULL DEFAULT 0,   -- выбрано файлов
  same INTEGER NOT NULL DEFAULT 0,     -- одинаковые файлы внутри пачки
  had INTEGER NOT NULL DEFAULT 0,      -- уже были у пользователя
  reused INTEGER NOT NULL DEFAULT 0,   -- готовый разбор уже был в базе
  skipped INTEGER NOT NULL DEFAULT 0,  -- не звук или больше 200 МБ
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS quran_rec_batches_user ON quran_rec_batches (user_id, created_at);

-- «Своя запись»: название, чтец и обложка из самого файла (просьба Mi 2026-12-16), пользователь может поменять.
-- tags: что было в файле (JSON {title, artist, album}); NULL — файл ещё не читали.
-- cover_key: обложка в R2; NULL — нет; '' — пользователь убрал её сам (из файла больше не ставим).
ALTER TABLE quran_recordings ADD COLUMN title TEXT NOT NULL DEFAULT '';
ALTER TABLE quran_recordings ADD COLUMN tags TEXT;
ALTER TABLE quran_recordings ADD COLUMN cover_key TEXT;

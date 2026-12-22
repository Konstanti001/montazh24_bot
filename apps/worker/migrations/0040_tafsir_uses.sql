-- «Из библиотеки в ролик» (Mi 2026-12-22): «эти кусочки надо для себя пронумеровать и потом сделать статистику: какие
-- комментарии мы больше всего используем».
-- Номер места, короткий и постоянный: вычитанные получают его сразу, остальные — когда впервые идут в ролик.
CREATE TABLE tafsir_numbers (no INTEGER PRIMARY KEY AUTOINCREMENT, n INTEGER NOT NULL UNIQUE);
INSERT INTO tafsir_numbers (n) SELECT n FROM tafsir_places WHERE origin = 'read' ORDER BY surah, ayah, pos;

-- Какие места каких книг ушли в ролики: строка на кусочек блокнота, пишется, когда нажали «Смонтировать». Живёт сама
-- по себе: тред могут удалить, а счёт остаётся. pid — «lib-<номер места>» у мест библиотеки.
CREATE TABLE tafsir_uses (
  post_id TEXT NOT NULL,
  pid TEXT NOT NULL,
  book TEXT NOT NULL,
  surah INTEGER NOT NULL,
  ayah INTEGER NOT NULL,
  made_at INTEGER NOT NULL,
  PRIMARY KEY (post_id, pid)
) WITHOUT ROWID;
CREATE INDEX idx_tafsir_uses_pid ON tafsir_uses (pid);
-- Ролики, смонтированные до этой таблицы.
INSERT OR IGNORE INTO tafsir_uses (post_id, pid, book, surah, ayah, made_at)
  SELECT p.id, COALESCE(j.value ->> 'pid', 'p' || (j.key + 1)), j.value ->> 'book', p.surah, p.ayah_from, p.updated_at
  FROM factory_posts p, json_each(p.content, '$.parts') j
  WHERE p.state IN ('rendering', 'ready', 'published') AND j.value ->> 'book' IS NOT NULL;

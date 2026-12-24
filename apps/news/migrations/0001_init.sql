-- Новость из ленты. Одна и та же второй раз не берётся: id считается от источника и адреса.
CREATE TABLE items (
  id           TEXT PRIMARY KEY,
  source       TEXT NOT NULL,
  title        TEXT NOT NULL,
  url          TEXT NOT NULL,
  published_at INTEGER NOT NULL,
  text         TEXT NOT NULL,
  links        TEXT NOT NULL DEFAULT '[]',
  -- new → fit | skip (отбор) → used (по ней есть пост)
  status       TEXT NOT NULL DEFAULT 'new',
  score        INTEGER,
  reason       TEXT,
  created_at   INTEGER NOT NULL
);
CREATE INDEX items_status ON items (status, published_at);

CREATE TABLE posts (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  -- news «Что вышло», idea «Что можно собрать», story «Как это собрано»
  rubric       TEXT NOT NULL,
  title        TEXT NOT NULL,
  body         TEXT NOT NULL,
  source_label TEXT,
  source_url   TEXT,
  item_id      TEXT,
  idea         TEXT,
  -- draft → publishing → published; draft → rejected; publishing → unsure (Telegram не ответил, мог и выйти)
  status       TEXT NOT NULL DEFAULT 'draft',
  -- Что Mi стоит проверить перед выходом; пусто, если сверка с источником прошла чисто.
  warning      TEXT,
  edited       INTEGER NOT NULL DEFAULT 0,
  message_id   INTEGER,
  url          TEXT,
  created_at   INTEGER NOT NULL,
  published_at INTEGER
);
CREATE INDEX posts_status ON posts (status, created_at);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
-- Автовыход выключен, включает только Mi.
INSERT INTO settings (key, value) VALUES ('auto', '0');

-- Каждый запуск: что нашлось, сколько стоил, какая ошибка.
CREATE TABLE runs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at   INTEGER,
  found      INTEGER NOT NULL DEFAULT 0,
  made       INTEGER NOT NULL DEFAULT 0,
  usd        REAL NOT NULL DEFAULT 0,
  note       TEXT
);

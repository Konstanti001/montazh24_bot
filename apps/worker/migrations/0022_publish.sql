-- Публикация готовых роликов в YouTube Shorts и Pinterest (Mi 2026-12-15).
-- Подключённые аккаунты: токены зашифрованы (AES-GCM, ключ из INTERNAL_SECRET), в базе их не прочитать.
CREATE TABLE social_accounts (
  user_id INTEGER NOT NULL,
  platform TEXT NOT NULL,            -- 'youtube' | 'pinterest'
  account_name TEXT,                 -- имя на площадке, если она его отдаёт
  refresh_enc TEXT NOT NULL,
  access_enc TEXT,
  access_expires INTEGER,
  board_id TEXT,                     -- Pinterest: доска по умолчанию
  board_name TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, platform)
);

-- Каждая публикация: черновик (ждёт подтверждения) → queued → uploading → done | error | cancelled.
CREATE TABLE publications (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  job_id TEXT NOT NULL,
  chat_id INTEGER NOT NULL,
  platform TEXT NOT NULL,
  status TEXT NOT NULL,
  privacy TEXT,
  board_id TEXT,
  remote_id TEXT,
  url TEXT,
  error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX publications_user ON publications(user_id, created_at);
CREATE INDEX publications_job ON publications(job_id);

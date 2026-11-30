-- «Текст в Reels» (trial): projects made from a text, their pictures, and the users' own cloned voices.
ALTER TABLE projects ADD COLUMN kind TEXT NOT NULL DEFAULT 'video';
ALTER TABLE jobs ADD COLUMN text_spec TEXT;

CREATE TABLE text_media (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  key TEXT NOT NULL,                          -- R2 key
  type TEXT NOT NULL,                         -- image | video
  name TEXT,
  bytes INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX text_media_project ON text_media(project_id, created_at);

CREATE TABLE voices (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'elevenlabs',
  provider_voice_id TEXT,
  kind TEXT NOT NULL DEFAULT 'quick',         -- quick | pro
  status TEXT NOT NULL,                       -- recording | creating | training | ready | deleted
  error TEXT,
  sample_sec REAL NOT NULL DEFAULT 0,
  samples INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX voices_user ON voices(user_id, status);

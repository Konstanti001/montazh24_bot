-- Users come from Telegram; id = Telegram user id.
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  username TEXT,
  first_name TEXT,
  language TEXT,
  plan TEXT NOT NULL DEFAULT 'free',          -- free | start | pro | business
  plan_until INTEGER,                         -- unix ms; paid plan valid until
  period_start INTEGER NOT NULL,              -- unix ms; start of current monthly period
  period_used INTEGER NOT NULL DEFAULT 0,     -- renders used in current period (paid plans)
  credits INTEGER NOT NULL DEFAULT 0,         -- one-off renders (free trial, packs)
  created_at INTEGER NOT NULL
);

CREATE TABLE brandbooks (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  config TEXT NOT NULL,                       -- JSON, validated by BrandbookSchema
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX brandbooks_user ON brandbooks(user_id);

CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  source_key TEXT NOT NULL,                   -- R2 key of the uploaded source
  transcript_key TEXT,                        -- R2 key of words JSON, after first render
  edits_used INTEGER NOT NULL DEFAULT 0,      -- free re-renders used
  created_at INTEGER NOT NULL
);
CREATE INDEX projects_user ON projects(user_id);

CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  chat_id INTEGER,                            -- where to send the result
  status TEXT NOT NULL,                       -- queued | starting | transcribing | rendering | uploading | done | error
  brandbook TEXT NOT NULL,                    -- JSON snapshot used for this render
  paid_with TEXT NOT NULL,                    -- plan | credit | edit
  output_key TEXT,
  output_bytes INTEGER,
  duration_sec REAL,
  error TEXT,
  status_message_id INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX jobs_user ON jobs(user_id, created_at);
CREATE INDEX jobs_project ON jobs(project_id);

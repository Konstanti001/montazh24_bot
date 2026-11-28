-- Admin panel: a log of what each user did, step by step, and a way to block a user.
CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  step TEXT NOT NULL,                         -- start | open_app | upload | render_start | done | edit | error | no_quota | ...
  ok INTEGER NOT NULL DEFAULT 1,              -- 0 = something went wrong on this step
  detail TEXT,                                -- short JSON with what matters for this step
  project_id TEXT,
  job_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX events_user ON events(user_id, created_at);
CREATE INDEX events_step ON events(step, created_at);

ALTER TABLE users ADD COLUMN blocked INTEGER NOT NULL DEFAULT 0;

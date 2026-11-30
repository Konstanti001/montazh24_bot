-- «Моя музыка»: every track a user uploads stays in their collection and is picked from a list.
-- A video remembers which track it used (brandbook audio.music.myTrackId), so a rebuild keeps its music.
CREATE TABLE music (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  key TEXT NOT NULL,                          -- R2 key (the old single track keeps its old key users/<id>/music)
  name TEXT NOT NULL,
  bytes INTEGER,
  duration_sec REAL,
  start_sec REAL NOT NULL DEFAULT 0,          -- the part of the track picked last time
  end_sec REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  used_at INTEGER NOT NULL                    -- last upload or render with it; the list is sorted by it
);
CREATE INDEX music_user ON music(user_id, used_at);

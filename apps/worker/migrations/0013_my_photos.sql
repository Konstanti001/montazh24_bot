-- «Мои фото»: photos and clips the user keeps in the profile (uploaded or saved from Pixabay / Pexels),
-- to pick for any reel later without searching again. Files: users/<id>/photos/<photo id>.
CREATE TABLE photos (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  key TEXT NOT NULL,
  thumb_key TEXT,                             -- a still picture for a saved clip (images are their own preview)
  type TEXT NOT NULL,                         -- image | video
  source TEXT NOT NULL,                       -- upload | pixabay | pexels
  origin_url TEXT,                            -- the stock file it was saved from, so it is not saved twice
  name TEXT,
  bytes INTEGER,
  status TEXT NOT NULL DEFAULT 'ready',       -- uploading | ready
  created_at INTEGER NOT NULL
);
CREATE INDEX photos_user ON photos(user_id, created_at);

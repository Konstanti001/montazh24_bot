-- «Контент-завод» (Mi 2026-12-19): цикл — серия Коран-рилсов по порядку аятов; пост — один ролик цикла со своими аятами
-- и текстом. Шаблон цикла (вид кадра, чтец, голос) один на все посты и хранится отдельно от содержимого постов.
CREATE TABLE factory_cycles (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  about TEXT NOT NULL DEFAULT '',
  -- CycleSettings (shared/factory.ts): что искать, промпт, уровень, шаг, откуда начать, расписание, запас.
  settings TEXT NOT NULL DEFAULT '{}',
  -- Настройки страницы «Reels Коран» без содержимого поста (templatePrefs); NULL — вид ещё не одобрен.
  template TEXT,
  -- С какого аята начнётся следующий пост, «73:6»; NULL — аяты цикла кончились.
  cursor TEXT,
  -- draft: вид или настройки ещё не заданы; active: посты готовятся; paused; done: аяты кончились.
  status TEXT NOT NULL DEFAULT 'draft',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_factory_cycles_user ON factory_cycles (user_id, created_at);

CREATE TABLE factory_posts (
  id TEXT PRIMARY KEY,
  cycle_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  n INTEGER NOT NULL,
  surah INTEGER NOT NULL,
  ayah_from INTEGER NOT NULL,
  ayah_to INTEGER NOT NULL,
  -- preparing: ИИ собирает текст; review: ждёт проверки; voiced: озвучен; rendering: монтируется; ready: в очереди на выход;
  -- published; skipped: пропущен владельцем; failed: не получилось подготовить.
  state TEXT NOT NULL DEFAULT 'preparing',
  -- { text, parts, poster, picked?, wish? }
  content TEXT NOT NULL DEFAULT '{}',
  error TEXT,
  tries INTEGER NOT NULL DEFAULT 0,
  -- 1: текст правил владелец (повторная подготовка его не затирает без просьбы).
  edited INTEGER NOT NULL DEFAULT 0,
  project_id TEXT,
  job_id TEXT,
  slot_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX idx_factory_posts_n ON factory_posts (cycle_id, n);
CREATE INDEX idx_factory_posts_state ON factory_posts (state, updated_at);

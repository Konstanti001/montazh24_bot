-- «Публикации» (Mi 2026-12-22: «удобная админ-панель… галочки, в какие соцсети… чтобы было видно, какой пост публикуется»).
-- Аккаунт площадки: кто это (канал, @имя), публиковать ли сюда по умолчанию, как (YouTube: public | unlisted) и что с входом.
ALTER TABLE social_accounts ADD COLUMN remote_id TEXT;
ALTER TABLE social_accounts ADD COLUMN handle TEXT;
ALTER TABLE social_accounts ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE social_accounts ADD COLUMN privacy TEXT;
-- 'reauth': площадка больше не принимает доступ, нужен новый вход (строка остаётся, чтобы панель это показала).
ALTER TABLE social_accounts ADD COLUMN error TEXT;

-- Публикация из очереди помнит свой пост очереди; проверка после выхода (Shorts ли это, открыт ли ролик всем).
ALTER TABLE publications ADD COLUMN queue_id TEXT;
ALTER TABLE publications ADD COLUMN checked_at INTEGER;
ALTER TABLE publications ADD COLUMN is_short INTEGER;
ALTER TABLE publications ADD COLUMN note TEXT;

-- Полоса: ряд роликов со своим временем выхода. Тред «Контент-завода» — id треда; разовые ролики — 'own:<user_id>'.
CREATE TABLE publish_lanes (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  times TEXT NOT NULL,               -- JSON ["12:00"]
  tz INTEGER NOT NULL DEFAULT 180,
  updated_at INTEGER NOT NULL
);

-- Очередь выхода. queued: ждёт (ролик может ещё собираться); out: отдан площадкам; removed: убран владельцем или не собрался.
CREATE TABLE publish_queue (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  lane TEXT NOT NULL,
  -- Место в полосе: номер поста треда или время добавления.
  ord INTEGER NOT NULL,
  job_id TEXT NOT NULL,
  post_id TEXT,                      -- пост «Контент-завода»
  title TEXT,                        -- своё название; NULL — по ролику
  description TEXT,                  -- своё описание; NULL — по ролику
  targets TEXT,                      -- JSON ["youtube","telegram"]; NULL — площадки, включённые в панели
  slot_at INTEGER,
  pinned INTEGER NOT NULL DEFAULT 0, -- 1: время поставил владелец
  status TEXT NOT NULL DEFAULT 'queued',
  told INTEGER NOT NULL DEFAULT 0,   -- 1: итог по всем площадкам уже отправлен в чат
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX publish_queue_user ON publish_queue(user_id, status, slot_at);
CREATE INDEX publish_queue_job ON publish_queue(job_id);
CREATE INDEX publications_queue ON publications(queue_id);

-- Расписание выключено, пока владелец сам его не включит: без этого из очереди ничего не выходит.
CREATE TABLE publish_settings (
  user_id INTEGER PRIMARY KEY,
  auto INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

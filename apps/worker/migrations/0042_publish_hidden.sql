-- «Готовые» в панели «Публикации»: ролик можно убрать из списка и вернуть. Сам ролик, его файл и проект остаются.
CREATE TABLE publish_hidden (
  job_id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX publish_hidden_user ON publish_hidden(user_id);
-- Решение владельца 2026-12-23: все его ролики, собранные до этого дня, из «Готовых» убраны.
INSERT INTO publish_hidden (job_id, user_id, created_at)
SELECT id, user_id, 1798068436000 FROM jobs WHERE user_id = 6568843772 AND status = 'done' AND output_key LIKE '%.mp4' AND created_at <= 1798068436000;

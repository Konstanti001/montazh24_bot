-- Номера проектов монтажа видео (М001…) и текста (Т001…) по порядку создания, как у Корана в 0016.
-- Новые проекты получают номер при первой сборке.
UPDATE projects SET num = (
  SELECT COUNT(*) FROM projects q
   WHERE q.user_id = projects.user_id AND q.kind = projects.kind AND q.created_at <= projects.created_at
     AND EXISTS (SELECT 1 FROM jobs j WHERE j.project_id = q.id)
) WHERE kind IN ('video', 'text') AND num IS NULL AND EXISTS (SELECT 1 FROM jobs j WHERE j.project_id = projects.id);

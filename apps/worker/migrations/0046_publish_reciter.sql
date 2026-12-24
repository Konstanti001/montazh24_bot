-- Имя чтеца в описаниях вышедших роликов (Mi 2026-12-24: «чтобы описание менялось», когда неизвестный чтец получит имя).
-- Публикация помнит своего чтеца и имя, с которым вышла: по ним видно, где имя уже не то.
ALTER TABLE publications ADD COLUMN reciter_id TEXT;
ALTER TABLE publications ADD COLUMN reciter_name TEXT;      -- '' — вышла без имени
-- Канал, куда ушёл ролик: номер поста в Telegram значит что-то только вместе с ним.
ALTER TABLE publications ADD COLUMN account_id TEXT;
-- Замена имени: на какое; wait (в работе) | ok, bad (сделано, но в чат ещё не сказано) | left (поправить руками) | skip.
ALTER TABLE publications ADD COLUMN rename_to TEXT;
ALTER TABLE publications ADD COLUMN rename_state TEXT;
ALTER TABLE publications ADD COLUMN rename_note TEXT;
ALTER TABLE publications ADD COLUMN rename_at INTEGER;      -- не раньше этого времени
CREATE INDEX publications_rename ON publications(rename_state, rename_at);

-- Какие права дал человек при входе (YouTube: менять описание можно только с отдельным правом). NULL — вход до этой правки.
ALTER TABLE social_accounts ADD COLUMN scope TEXT;

-- То, что вышло раньше: чтец и имя берутся из самого ролика.
UPDATE publications SET
  reciter_id = (SELECT json_extract(j.text_spec, '$.quran.reciter') FROM jobs j WHERE j.id = job_id AND json_valid(j.text_spec) AND COALESCE(json_extract(j.text_spec, '$.quran.read'), 'ar') != 'tr'),
  reciter_name = (SELECT json_extract(j.text_spec, '$.quran.reciterTitle.ru') FROM jobs j WHERE j.id = job_id AND json_valid(j.text_spec)),
  account_id = (SELECT a.remote_id FROM social_accounts a WHERE a.user_id = publications.user_id AND a.platform = publications.platform)
WHERE status = 'done';
UPDATE publications SET reciter_id = NULL WHERE reciter_id NOT LIKE 'own.%';
UPDATE publications SET reciter_name = '' WHERE reciter_id IS NOT NULL AND (reciter_name IS NULL OR reciter_name LIKE 'Неизвестн%' OR reciter_name LIKE 'неизвестн%' OR reciter_name LIKE 'unknown%' OR reciter_name IN ('Своя запись', 'Запись из коллекции'));

-- «Скрытые» записи (Mi 2026-12-23): запись убрана из «Кто читает», её файлы, нарезка и разбор остаются, в «Моих записях»
-- она лежит в списке «Скрытые» и возвращается одной кнопкой. Копии скрытой записи в коллекции тоже не предлагаются.
ALTER TABLE quran_recordings ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;
-- Скрыть сразу по просьбе владельца: его пачку от 17 декабря 2026 и его записи из тех же альбомов, загруженные по одной.
UPDATE quran_recordings SET hidden = 1
 WHERE user_id = 6568843772
   AND batch_id IN (SELECT id FROM quran_rec_batches WHERE user_id = 6568843772 AND created_at >= 1797465600000 AND created_at < 1797552000000);
UPDATE quran_recordings SET hidden = 1
 WHERE user_id = 6568843772 AND hidden = 0
   AND json_extract(CASE WHEN json_valid(tags) THEN tags END, '$.album') IN (
     SELECT json_extract(CASE WHEN json_valid(b.tags) THEN b.tags END, '$.album') FROM quran_recordings b
      WHERE b.user_id = 6568843772 AND b.hidden = 1 AND json_extract(CASE WHEN json_valid(b.tags) THEN b.tags END, '$.album') != '');

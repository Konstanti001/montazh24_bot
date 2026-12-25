-- «Коран с переводом» (Mi 2026-12-25: «вот у нас есть Коран по темам, тред. Его копируешь… и на основании его делаешь уже с
-- переводом… с озвучкой»): копия треда «Коран по темам» его владельца, тем же, что кнопка «Сделать копию с переводом»
-- (`copyThread`, apps/worker/src/factory/voice.ts). Копия не запущена: ни сборок, ни расхода, пока владелец сам не соберёт
-- пробный ролик. Прежний тред не меняется. У кого такого треда нет, ничего не появляется.
INSERT OR IGNORE INTO factory_cycles (id, user_id, name, about, settings, template, cursor, status, created_at, updated_at)
SELECT 'c0b1ada0-0054-4000-8000-202612250054', user_id, 'Коран с переводом', about,
       json_set(settings, '$.auto', json('true'), '$.check', json('true'), '$.trial', json('true'), '$.voice', json('{"tr":true,"when":"end","by":"tts","tafsir":false,"who":null}')),
       template, json_extract(settings, '$.start.surah') || ':' || json_extract(settings, '$.start.ayah'), 'draft',
       CAST(strftime('%s', 'now') AS INTEGER) * 1000, CAST(strftime('%s', 'now') AS INTEGER) * 1000
  FROM factory_cycles
 WHERE json_extract(settings, '$.read') = 1 AND json_extract(settings, '$.cut') = 'topics' AND json_extract(settings, '$.once') IS NULL
   AND template IS NOT NULL AND json_extract(settings, '$.start.surah') IS NOT NULL
 ORDER BY name = 'Коран по темам' DESC, created_at DESC LIMIT 1;
INSERT OR IGNORE INTO factory_tafsir (cycle_id, surah, ayah_from, ayah_to, step, text, sources, passed, own, sig, cost, updated_at)
SELECT 'c0b1ada0-0054-4000-8000-202612250054', surah, ayah_from, ayah_to, step, text, sources, passed, own, sig, cost, updated_at
  FROM factory_tafsir
 WHERE (text IS NOT NULL OR own IS NOT NULL) AND cycle_id = (
   SELECT id FROM factory_cycles
    WHERE id <> 'c0b1ada0-0054-4000-8000-202612250054' AND json_extract(settings, '$.read') = 1 AND json_extract(settings, '$.cut') = 'topics' AND json_extract(settings, '$.once') IS NULL
      AND template IS NOT NULL AND json_extract(settings, '$.start.surah') IS NOT NULL
    ORDER BY name = 'Коран по темам' DESC, created_at DESC LIMIT 1)
   AND EXISTS (SELECT 1 FROM factory_cycles WHERE id = 'c0b1ada0-0054-4000-8000-202612250054');

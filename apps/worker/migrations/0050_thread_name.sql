-- «Название треда» — вставка в названии роликов (Mi 2026-12-24: «я создаю тред, который называется „Коран по темам“… поменяю
-- название, просто напишу „Коран“, значит автоподстановка будет „Коран“»). Имя, которое тред получал сам, теряет хвост с
-- сурами: он стоит в списке строкой ниже. Вписанное руками не трогаем.
UPDATE factory_cycles SET name = 'Коран по темам'
 WHERE name GLOB 'Коран по темам: суры [0-9]*–[0-9]*' AND json_extract(settings, '$.read') = 1 AND json_extract(settings, '$.cut') = 'topics';
UPDATE publish_lanes SET name = 'Коран по темам' WHERE id IN (SELECT id FROM factory_cycles WHERE name = 'Коран по темам');
-- Своё название роликов, которое начинается нашими словами: теперь это та же вставка, и оно идёт за названием треда.
UPDATE factory_cycles SET settings = json_set(settings, '$.post.title', '{название треда}' || substr(json_extract(settings, '$.post.title'), 15))
 WHERE name = 'Коран по темам' AND json_extract(settings, '$.post.title') LIKE 'Коран по темам: %';

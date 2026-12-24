-- «Шаблон описания» (Mi 2026-12-24: «нам надо сделать шаблон описания… когда в соцсети формируется описание»): текст с
-- вставками вроде {сура} и {мысль}, из которого собирается описание каждого Коран-ролика, и ссылка владельца для {сайт}.
-- NULL — исходный шаблон и исходная ссылка (lib/publish-template.ts).
ALTER TABLE publish_settings ADD COLUMN template TEXT;
ALTER TABLE publish_settings ADD COLUMN site TEXT;

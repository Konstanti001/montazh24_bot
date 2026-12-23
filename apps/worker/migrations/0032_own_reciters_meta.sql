-- Данные записей своего чтеца (Mi 2026-12-20): имя латиницей, язык подписей, вид названия, альбом и обложка на всего
-- чтеца; у суры своё название (если админ поправил), что было вшито в файл и какая обложка уже нарисована.
ALTER TABLE own_reciters ADD COLUMN name_en TEXT NOT NULL DEFAULT '';
ALTER TABLE own_reciters ADD COLUMN album TEXT NOT NULL DEFAULT '';
ALTER TABLE own_reciters ADD COLUMN meta_lang TEXT NOT NULL DEFAULT 'ru';
ALTER TABLE own_reciters ADD COLUMN title_form TEXT NOT NULL DEFAULT 'name';
ALTER TABLE own_reciters ADD COLUMN cover_mode TEXT NOT NULL DEFAULT '';
ALTER TABLE own_reciters ADD COLUMN cover_stamp INTEGER NOT NULL DEFAULT 0;
ALTER TABLE own_reciter_surahs ADD COLUMN title TEXT NOT NULL DEFAULT '';
ALTER TABLE own_reciter_surahs ADD COLUMN tags TEXT;
ALTER TABLE own_reciter_surahs ADD COLUMN cover_stamp INTEGER NOT NULL DEFAULT 0;

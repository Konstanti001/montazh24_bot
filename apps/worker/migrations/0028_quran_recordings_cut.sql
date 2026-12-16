-- «Своя запись»: как звучат склейки (просьба Mi 2026-12-16: щелчки и перепады после вырезанных повторов).
-- cut_opts: JSON {smooth мс, gapIn с, breath с} (RecCutOpts); NULL — по умолчанию. Смена настроек режет запись заново
-- из файла в хранилище, загружать снова не нужно.
-- joins: сколько аятов чтец связал со следующим без остановки (там можно поставить вдох);
-- repeats: сколько повторов вырезано при последней нарезке.
ALTER TABLE quran_recordings ADD COLUMN cut_opts TEXT;
ALTER TABLE quran_recordings ADD COLUMN joins INTEGER NOT NULL DEFAULT 0;
ALTER TABLE quran_recordings ADD COLUMN repeats INTEGER NOT NULL DEFAULT 0;

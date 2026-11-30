-- The user's own subtitle looks («Мои стили»): JSON array of {id, name, style}.
ALTER TABLE users ADD COLUMN text_presets TEXT;

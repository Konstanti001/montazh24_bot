-- «Видео → Reels» и «Текст или аудио → Reels»: the choices on the pages and the settings moved to «Настройки»
-- (stock source, voice of the translation, colours of motion graphics), restored next time (JSON).
ALTER TABLE users ADD COLUMN ui_prefs TEXT;

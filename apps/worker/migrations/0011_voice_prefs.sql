-- «Настройки → Голос»: the user's voice, reading manner, speed, pause, Arabic voice and preview phrase (JSON).
ALTER TABLE users ADD COLUMN voice_prefs TEXT;

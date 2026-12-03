-- «Настройки → Логотип»: whether the user's logo goes on every new video, and where and how big (JSON, LogoSchema).
ALTER TABLE users ADD COLUMN logo_prefs TEXT;

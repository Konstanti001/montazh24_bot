-- ElevenLabs подключается впервые (2026-12-22), сразу на новейшей модели v4. До этого ключа не было, поэтому
-- «Multilingual v2» в сохранённых настройках голоса — не чей-то выбор, а прежнее значение по умолчанию.
UPDATE users SET voice_prefs = json_set(voice_prefs, '$.elevenModel', 'eleven_v4')
 WHERE voice_prefs IS NOT NULL AND json_valid(voice_prefs) AND json_extract(voice_prefs, '$.elevenModel') = 'eleven_multilingual_v2';

-- Проверка постов прямо в чате с ботом.
-- chat_message: сообщение, где пост показан Mi (пусто: ещё не показан, 0: показываем прямо сейчас).
-- prev: прошлая версия {title, body}, чтобы просьба «верни как было» сработала.
ALTER TABLE posts ADD COLUMN chat_message INTEGER;
ALTER TABLE posts ADD COLUMN prev TEXT;

-- Новый знак канала на картинке (Mi: «синий-бирюзовый нормально»): черновики приходят Mi ещё раз.
UPDATE posts SET chat_message = -ABS(chat_message) WHERE status = 'draft' AND chat_message IS NOT NULL;
INSERT INTO settings (key, value) VALUES ('notice', 'На картинках теперь новый знак, как на аватарке канала. Слова в постах те же, смотрите только эти новые версии.')
ON CONFLICT (key) DO UPDATE SET value = excluded.value;

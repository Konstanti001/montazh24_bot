-- Знак канала на картинке: черновики приходят Mi ещё раз, перед ними одно письмо, что поменялось.
UPDATE posts SET chat_message = -ABS(chat_message) WHERE status = 'draft' AND chat_message IS NOT NULL;
INSERT INTO settings (key, value) VALUES ('notice', 'На картинках появился знак канала: кубики с «Ai». Слова в постах те же, поэтому смотрите только эти новые версии.')
ON CONFLICT (key) DO UPDATE SET value = excluded.value;

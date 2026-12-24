-- Знак, еле видный код на фоне и адрес abushaddad.com (просьбы Mi 2026-12-24): черновики приходят Mi один раз, со всем сразу.
UPDATE posts SET chat_message = -ABS(chat_message) WHERE status = 'draft' AND chat_message IS NOT NULL;
INSERT INTO settings (key, value) VALUES ('notice', 'На картинках теперь новый знак, еле видный код на фоне и адрес abushaddad.com. Слова в постах те же, смотрите только эти новые версии.')
ON CONFLICT (key) DO UPDATE SET value = excluded.value;

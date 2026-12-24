-- Код на фоне мельче, под наклоном и вдали (Mi 2026-12-24: «текст поменьше, и под наклоном»): черновики приходят Mi ещё раз.
UPDATE posts SET chat_message = -ABS(chat_message) WHERE status = 'draft' AND chat_message IS NOT NULL;
INSERT INTO settings (key, value) VALUES ('notice', 'Код на фоне картинок теперь мелкий, под наклоном и вдали, строк намного больше. Слова в постах те же, смотрите только эти новые версии.')
ON CONFLICT (key) DO UPDATE SET value = excluded.value;

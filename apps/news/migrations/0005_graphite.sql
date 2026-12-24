-- Mi 2026-12-24 выбрал(а) вид картинки: графит, подпись внизу, без имени. Черновики, которые уже приходили, придут заново.
UPDATE posts SET chat_message = -ABS(chat_message) WHERE status = 'draft' AND chat_message IS NOT NULL;
UPDATE settings SET value = replace(value, 'Фон на картинке пока временный: когда выберете шаблон, он сменится.', 'Картинка такая, как вы выбрали: графит, подпись внизу. Вместо имени пока слоган «От идеи до программы», его можно поменять на ваш.') WHERE key = 'notice';

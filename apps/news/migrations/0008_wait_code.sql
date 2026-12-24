-- Mi просит ещё и еле видный код на фоне карточки: посты уйдут один раз, уже с ним (следующая миграция).
UPDATE posts SET chat_message = ABS(chat_message) WHERE status = 'draft' AND chat_message < 0;
UPDATE settings SET value = '' WHERE key = 'notice';

-- «Как в YouTube» (Mi 2026-12-24: «трафарет должен быть… реальный»): над роликом стоят настоящие имя и картинка канала.
-- Картинку отдаёт YouTube, бот спрашивает её раз в неделю.
ALTER TABLE social_accounts ADD COLUMN avatar TEXT;
ALTER TABLE social_accounts ADD COLUMN avatar_at INTEGER;

-- Название роликов «Коран по темам» теперь общее на весь тред («Коран по темам: …») и считается перед выходом. Роликам,
-- которые уже ждут в очереди, прежнее записано автоматически: оно начинается с их темы. Своё, вписанное руками, остаётся.
UPDATE publish_queue SET title = NULL WHERE status = 'queued' AND title LIKE (
  SELECT json_extract(f.content, '$.theme.title') || ' · Сура %' FROM factory_posts f JOIN factory_cycles c ON c.id = f.cycle_id
   WHERE f.id = publish_queue.post_id AND json_extract(c.settings, '$.read') = 1 AND json_extract(c.settings, '$.cut') = 'topics');

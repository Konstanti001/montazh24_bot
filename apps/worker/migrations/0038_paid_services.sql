-- Платные сервисы (Mi 2026-12-22): когда бот в последний раз смотрел тариф и о каком списании уже напомнил владельцу.
CREATE TABLE paid_services (
  service TEXT PRIMARY KEY,      -- 'elevenlabs'
  checked_at INTEGER NOT NULL,
  reminded_for INTEGER           -- время списания (мс), о котором напоминание уже ушло
);

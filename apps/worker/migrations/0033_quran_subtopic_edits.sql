-- Наши правки подтем «Аятов по темам» (просьба Mi 2026-12-20: «взять подтемы под свой контроль»): разделить подтему,
-- сдвинуть границу, переименовать, вписать тему ИИ «Контент-завода». Правка лежит на целом руку и заменяет его подтемы
-- QUL (packages/shared/src/quran-themes.ts, subtopicsOfRuku). Нет строки — подтемы QUL как были.
CREATE TABLE IF NOT EXISTS quran_subtopic_edits (
  ruku INTEGER PRIMARY KEY,          -- номер руку 1..557
  parts TEXT NOT NULL,               -- JSON: [[аят начала, название], ...] по порядку, первая с начала руку
  user_id INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

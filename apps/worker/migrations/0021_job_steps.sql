-- Статистика сборок (Mi 2026-12-15): когда сборку взяли из очереди, когда контейнер её принял, и сколько шёл каждый шаг.
ALTER TABLE jobs ADD COLUMN started_at INTEGER;
ALTER TABLE jobs ADD COLUMN accepted_at INTEGER;
ALTER TABLE jobs ADD COLUMN steps TEXT;

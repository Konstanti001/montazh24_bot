-- «Свои чтецы» (Mi 2026-12-15): суры, нарезанные до выпуска «вырезать повторы» (PR #229, 2026-12-15 20:46 UTC),
-- и Аль-Анам, прерванная этим выпуском, режутся заново. Файлы сур остаются, файлы аятов заменятся новыми.
UPDATE own_reciter_surahs
SET status = 'waiting', progress = 0, attempts = 0, error = NULL
WHERE (status = 'ready' AND updated_at < 1797367560000) OR status = 'error';

-- Сборку, оборванную выпуском (контейнер перезапускается), запускаем заново один раз. Счётчик не даёт зациклиться.
ALTER TABLE jobs ADD COLUMN restarts INTEGER NOT NULL DEFAULT 0;

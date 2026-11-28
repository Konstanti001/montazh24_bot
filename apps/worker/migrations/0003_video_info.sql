-- What the user sees in "Мои ролики": a name, and the source's size and length for "before / after".
ALTER TABLE projects ADD COLUMN title TEXT;
ALTER TABLE projects ADD COLUMN source_bytes INTEGER;
ALTER TABLE projects ADD COLUMN source_duration REAL;

-- Re-render without uploading again: the source is replaced by a smaller working copy and kept 7 days.
ALTER TABLE projects ADD COLUMN source_compact INTEGER NOT NULL DEFAULT 0;
ALTER TABLE projects ADD COLUMN source_deleted INTEGER NOT NULL DEFAULT 0;
CREATE INDEX projects_created ON projects(source_deleted, created_at);

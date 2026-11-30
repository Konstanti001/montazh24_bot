-- «Текст в Reels»: a project can be saved as a draft (text, voice, pictures, music) and built later.
ALTER TABLE projects ADD COLUMN draft TEXT;
ALTER TABLE projects ADD COLUMN draft_at INTEGER;

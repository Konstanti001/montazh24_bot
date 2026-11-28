-- Motion graphics: the timeline (JSON) a video was drawn with. Edits change it here and render again
-- without asking the model to plan the whole video again.
ALTER TABLE jobs ADD COLUMN motion TEXT;

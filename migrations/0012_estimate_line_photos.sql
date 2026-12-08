-- A photo shown on one line of one estimate. It is kept for about 3 weeks and then removed; the estimate stays.
-- estimate_lines.photo: NULL = show the product's own photo (found by name), 'none' = no photo, otherwise the id below.
ALTER TABLE estimate_lines ADD COLUMN photo TEXT;
CREATE TABLE estimate_photos (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Curtain calculations saved for a customer who has not decided yet, to be changed and turned into an estimate later.
-- The customer is written on the calculation itself; a customer row is only made when the estimate is saved.
CREATE TABLE calculations (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  place TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  -- The windows exactly as typed in the calculator (JSON)
  rows TEXT NOT NULL,
  -- What it came to when last saved (paise), the curtain types in it ("|" between them) and how many windows, for the list
  total INTEGER NOT NULL DEFAULT 0,
  kinds TEXT NOT NULL DEFAULT '',
  windows INTEGER NOT NULL DEFAULT 0,
  -- The latest estimate made from it. Not a foreign key, so deleting that estimate never fails because of it.
  estimate_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX calculations_updated ON calculations(updated_at);

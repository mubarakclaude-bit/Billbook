-- The curtain calculator's rules, kept for the whole shop (2026-11-19) so every calculator user follows the
-- owner's. JSON of `Rules` in src/lib/curtain-calc.ts; empty until the owner's calculator first sends its own.
ALTER TABLE settings ADD COLUMN calc_rules TEXT NOT NULL DEFAULT '';

-- Phones that asked for notifications (Web Push). One row per phone; removed when the phone turns them off
-- or the push service says the phone is gone.
CREATE TABLE push_subs (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

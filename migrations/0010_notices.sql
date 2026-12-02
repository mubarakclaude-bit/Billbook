-- Automatic notifications (2026-11-20). The hourly check (src/lib/alerts.ts) writes one row here for each thing it
-- has told the owner about, so nothing is sent twice: "due:12:2026-10-01", "evening:2026-11-20", "stock:4" and so on.
CREATE TABLE notices (
  key TEXT PRIMARY KEY,
  sent_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- The kinds of notification the owner switched off, "|" between them ("evening|week"). Empty means all are on.
ALTER TABLE settings ADD COLUMN notify_off TEXT NOT NULL DEFAULT '';

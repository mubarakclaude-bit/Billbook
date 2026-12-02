-- Calculator users (2026-11-19): people the owner lets into the curtain calculator and Window Studio only.
-- The owner's own login stays role 'owner'. A calculator user signs in through their own link (/u/<link_code>)
-- with the user name and password the owner chose. Removing one switches it off (active = 0), so the name
-- stays on what they saved.
ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'owner';
ALTER TABLE users ADD COLUMN name TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN link_code TEXT;
ALTER TABLE users ADD COLUMN active INTEGER NOT NULL DEFAULT 1;
CREATE UNIQUE INDEX users_link_code ON users(link_code);

-- Who saved a calculation: their user id, and their name as it was then (empty for the owner)
ALTER TABLE calculations ADD COLUMN user_id INTEGER;
ALTER TABLE calculations ADD COLUMN saved_by TEXT NOT NULL DEFAULT '';
CREATE INDEX calculations_user ON calculations(user_id);

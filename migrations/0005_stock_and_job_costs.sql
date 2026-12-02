-- Stock: what the shop holds. A purchase with a count or length adds to it; using it on a job takes from it.
-- The amount in hand is always the sum of an item's moves, so it can never drift from its history.
CREATE TABLE stock (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  unit TEXT NOT NULL DEFAULT 'Nos.',
  -- What one unit cost the last time it was bought; stock used on a job is valued at this
  last_price INTEGER NOT NULL DEFAULT 0,
  -- Set when the stock item is one of the shop's cloths
  item_id INTEGER REFERENCES items(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE stock_moves (
  id INTEGER PRIMARY KEY,
  stock_id INTEGER NOT NULL REFERENCES stock(id),
  move_date TEXT NOT NULL,
  -- Positive when stock comes in, negative when it goes out
  qty REAL NOT NULL,
  -- 'purchase' = bought, 'use' = used on an estimate's job, 'set' = corrected to what is on the shelf
  kind TEXT NOT NULL CHECK (kind IN ('purchase', 'use', 'set')),
  unit_price INTEGER NOT NULL DEFAULT 0,
  expense_id INTEGER REFERENCES expenses(id) ON DELETE CASCADE,
  estimate_id INTEGER REFERENCES estimates(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX stock_moves_stock ON stock_moves(stock_id);
CREATE INDEX stock_moves_estimate ON stock_moves(estimate_id);

-- An expense can be tagged to the estimate it was spent on. It still counts once, in Money out.
ALTER TABLE expenses ADD COLUMN estimate_id INTEGER REFERENCES estimates(id);
CREATE INDEX expenses_estimate ON expenses(estimate_id);

-- Purchases already recorded with a count or length become the opening stock
INSERT INTO stock (name, unit, last_price, item_id)
SELECT e.description, CASE WHEN e.unit = '' THEN 'Nos.' ELSE e.unit END, e.unit_price,
       (SELECT id FROM items WHERE category = 'cloth' AND name = e.description COLLATE NOCASE LIMIT 1)
FROM expenses e
WHERE e.kind = 'purchase' AND e.qty IS NOT NULL
  AND e.id = (SELECT MAX(id) FROM expenses WHERE kind = 'purchase' AND qty IS NOT NULL AND description = e.description COLLATE NOCASE);

INSERT INTO stock_moves (stock_id, move_date, qty, kind, unit_price, expense_id)
SELECT s.id, e.exp_date, e.qty, 'purchase', e.unit_price, e.id
FROM expenses e JOIN stock s ON s.name = e.description COLLATE NOCASE
WHERE e.kind = 'purchase' AND e.qty IS NOT NULL;

-- Made-up purchases, stock and job expenses, so Stock and "Expenses on this job" have something to show.
-- Remove with the rest of the demo data: wipe expenses, stock_moves and stock.
-- Purchases with a count or length (Money out, and into stock)
INSERT INTO expenses (exp_date, category, description, amount, kind, qty, unit, unit_price) VALUES
  ('2026-09-12', 'Cloth', 'Dimout', 1500000, 'purchase', 100, 'Mtr', 15000),
  ('2026-09-12', 'Cloth', 'Casio', 1260000, 'purchase', 60, 'Mtr', 21000),
  ('2026-09-20', 'Cloth', 'Cotton Sheer', 960000, 'purchase', 40, 'Mtr', 24000),
  ('2026-09-25', 'Cloth', 'Ananyanet', 725000, 'purchase', 50, 'Mtr', 14500),
  ('2026-09-14', '', 'Curtain hooks', 100000, 'purchase', 500, 'Nos.', 200),
  ('2026-09-14', '', 'Clamp 1 inch', 250000, 'purchase', 200, 'Nos.', 1250),
  ('2026-09-18', '', 'Screws box', 54000, 'purchase', 12, 'Nos.', 4500),
  ('2026-09-22', '', 'Curtain track', 480000, 'purchase', 80, 'Mtr', 6000),
  ('2026-10-02', '', 'Eyelet rings', 90000, 'purchase', 300, 'Nos.', 300),
  ('2026-10-05', '', 'Lining cloth', 330000, 'purchase', 30, 'Mtr', 11000);
-- A purchase with no count: an expense only, never stock
INSERT INTO expenses (exp_date, category, description, amount, kind) VALUES ('2026-09-28', '', 'Drill machine', 320000, 'purchase');

INSERT INTO stock (name, unit, last_price, item_id)
SELECT e.description, e.unit, e.unit_price, (SELECT id FROM items WHERE category = 'cloth' AND name = e.description COLLATE NOCASE LIMIT 1)
FROM expenses e WHERE e.kind = 'purchase' AND e.qty IS NOT NULL AND NOT EXISTS (SELECT 1 FROM stock WHERE name = e.description COLLATE NOCASE);

INSERT INTO stock_moves (stock_id, move_date, qty, kind, unit_price, expense_id)
SELECT s.id, e.exp_date, e.qty, 'purchase', e.unit_price, e.id
FROM expenses e JOIN stock s ON s.name = e.description COLLATE NOCASE
WHERE e.kind = 'purchase' AND e.qty IS NOT NULL AND NOT EXISTS (SELECT 1 FROM stock_moves WHERE expense_id = e.id);

-- Stock used on the three newest agreed estimates (a record only, nothing added to Money out)
INSERT INTO stock_moves (stock_id, move_date, qty, kind, unit_price, estimate_id) SELECT id, '2026-10-08', -38, 'use', last_price, (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 0) FROM stock WHERE name = 'Dimout' AND (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 0) IS NOT NULL;
INSERT INTO stock_moves (stock_id, move_date, qty, kind, unit_price, estimate_id) SELECT id, '2026-10-08', -120, 'use', last_price, (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 0) FROM stock WHERE name = 'Curtain hooks' AND (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 0) IS NOT NULL;
INSERT INTO stock_moves (stock_id, move_date, qty, kind, unit_price, estimate_id) SELECT id, '2026-10-08', -14, 'use', last_price, (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 0) FROM stock WHERE name = 'Curtain track' AND (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 0) IS NOT NULL;
INSERT INTO stock_moves (stock_id, move_date, qty, kind, unit_price, estimate_id) SELECT id, '2026-10-08', -60, 'use', last_price, (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 1) FROM stock WHERE name = 'Casio' AND (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 1) IS NOT NULL;
INSERT INTO stock_moves (stock_id, move_date, qty, kind, unit_price, estimate_id) SELECT id, '2026-10-08', -36, 'use', last_price, (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 1) FROM stock WHERE name = 'Clamp 1 inch' AND (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 1) IS NOT NULL;
INSERT INTO stock_moves (stock_id, move_date, qty, kind, unit_price, estimate_id) SELECT id, '2026-10-08', -2, 'use', last_price, (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 1) FROM stock WHERE name = 'Screws box' AND (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 1) IS NOT NULL;
INSERT INTO stock_moves (stock_id, move_date, qty, kind, unit_price, estimate_id) SELECT id, '2026-10-08', -22, 'use', last_price, (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 2) FROM stock WHERE name = 'Cotton Sheer' AND (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 2) IS NOT NULL;
INSERT INTO stock_moves (stock_id, move_date, qty, kind, unit_price, estimate_id) SELECT id, '2026-10-08', -96, 'use', last_price, (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 2) FROM stock WHERE name = 'Eyelet rings' AND (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 2) IS NOT NULL;
INSERT INTO stock_moves (stock_id, move_date, qty, kind, unit_price, estimate_id) SELECT id, '2026-10-08', -22, 'use', last_price, (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 2) FROM stock WHERE name = 'Lining cloth' AND (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 2) IS NOT NULL;

-- Money paid for those jobs that was not from stock (Money out, tagged to the estimate)
INSERT INTO expenses (exp_date, category, description, amount, estimate_id) SELECT '2026-10-08', 'Travel', 'Demo', 60000, (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 0) WHERE (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 0) IS NOT NULL;
INSERT INTO expenses (exp_date, category, description, amount, estimate_id) SELECT '2026-10-08', 'Tea', 'Demo', 12000, (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 0) WHERE (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 0) IS NOT NULL;
INSERT INTO expenses (exp_date, category, description, amount, estimate_id) SELECT '2026-10-07', 'Fitting labour', 'Demo', 150000, (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 1) WHERE (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 1) IS NOT NULL;
INSERT INTO expenses (exp_date, category, description, amount, estimate_id) SELECT '2026-10-07', 'Travel', 'Demo', 45000, (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 2) WHERE (SELECT id FROM estimates WHERE status = 'confirmed' ORDER BY id DESC LIMIT 1 OFFSET 2) IS NOT NULL;

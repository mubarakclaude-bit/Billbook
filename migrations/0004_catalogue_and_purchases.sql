-- Products get categories: the curtain types the shop makes, the cloths it sells, and everything else.
-- A curtain type can need cloth. A cloth has a purchase price (cost); its selling price (rate) is cost + the shop's margin.
ALTER TABLE items ADD COLUMN category TEXT NOT NULL DEFAULT 'other';
ALTER TABLE items ADD COLUMN needs_cloth INTEGER NOT NULL DEFAULT 0;
ALTER TABLE items ADD COLUMN cost INTEGER NOT NULL DEFAULT 0;
ALTER TABLE settings ADD COLUMN cloth_margin INTEGER NOT NULL DEFAULT 8000;

-- A purchase is an expense with a name, a price per unit and, optionally, a count or length.
ALTER TABLE expenses ADD COLUMN kind TEXT NOT NULL DEFAULT 'expense';
ALTER TABLE expenses ADD COLUMN qty REAL;
ALTER TABLE expenses ADD COLUMN unit TEXT NOT NULL DEFAULT '';
ALTER TABLE expenses ADD COLUMN unit_price INTEGER NOT NULL DEFAULT 0;

-- The earlier products move to "Other", after the new lists. Two are replaced by new curtain types.
UPDATE items SET position = position + 1000;
UPDATE items SET active = 0 WHERE name IN ('Pleat Curtain', 'Venetian Blinds');

-- Curtain types and prices given by the owner on 2026-10-10 (prices in paise)
INSERT INTO items (category, position, name, unit, rate, needs_cloth) VALUES
  ('curtain', 1, 'Pleat curtain', 'Rft', 36000, 1),
  ('curtain', 2, 'Ripple fold', 'Rft', 45000, 1),
  ('curtain', 3, 'Eyelet (Aluminium channel)', 'Rft', 29000, 1),
  ('curtain', 4, 'Eyelet (SS channel)', 'Rft', 36000, 1),
  ('curtain', 5, 'Roman blinds', 'Sq.ft', 12500, 1),
  ('curtain', 6, 'Zebra blinds', 'Sq.ft', 11000, 0),
  ('curtain', 7, 'Venetian blinds', 'Sq.ft', 14500, 0),
  ('curtain', 8, 'Wooden blinds', 'Sq.ft', 42000, 0),
  ('curtain', 9, 'Vertical blinds', 'Sq.ft', 13000, 0),
  ('curtain', 10, 'PVC outdoor curtain', 'Sq.ft', 10000, 0);

-- Cloths from the owner's price list: cost is the purchase price per metre, rate is cost + Rs 80
INSERT INTO items (category, position, name, unit, cost, rate) VALUES
  ('cloth', 101, 'Austria (Velvet)', 'Mtr', 35000, 43000),
  ('cloth', 102, 'Ananyanet', 'Mtr', 14500, 22500),
  ('cloth', 103, 'Casio', 'Mtr', 21000, 29000),
  ('cloth', 104, 'Cotton Sheer', 'Mtr', 24000, 32000),
  ('cloth', 105, 'Dimout', 'Mtr', 15000, 23000),
  ('cloth', 106, 'Extra', 'Mtr', 20500, 28500),
  ('cloth', 107, 'Elica', 'Mtr', 29000, 37000),
  ('cloth', 108, 'Elica (Luxury)', 'Mtr', 38000, 46000),
  ('cloth', 109, 'Fairway', 'Mtr', 86000, 94000),
  ('cloth', 110, 'Figo', 'Mtr', 21500, 29500),
  ('cloth', 111, 'Figo Net (No 4,5)', 'Mtr', 17000, 25000),
  ('cloth', 112, 'Forever Liquid Sheer', 'Mtr', 14000, 22000),
  ('cloth', 113, 'Forever Crystel Sheer', 'Mtr', 21000, 29000),
  ('cloth', 114, 'Forus', 'Mtr', 25500, 33500),
  ('cloth', 115, 'Grain', 'Mtr', 30000, 38000),
  ('cloth', 116, 'Grain Net', 'Mtr', 28500, 36500),
  ('cloth', 117, 'Galaxy Net', 'Mtr', 21000, 29000),
  ('cloth', 118, 'Icon', 'Mtr', 20000, 28000),
  ('cloth', 119, 'Ice Crush', 'Mtr', 8900, 16900),
  ('cloth', 120, 'Jewels', 'Mtr', 28500, 36500),
  ('cloth', 121, 'Kunzum', 'Mtr', 22500, 30500),
  ('cloth', 122, 'Lining', 'Mtr', 7400, 15400),
  ('cloth', 123, 'Linko Net Line 54''', 'Mtr', 17500, 25500),
  ('cloth', 124, 'Linko Net 54''', 'Mtr', 16000, 24000),
  ('cloth', 125, 'Luxury 48''', 'Mtr', 36000, 44000),
  ('cloth', 126, 'Luxury 54''', 'Mtr', 38000, 46000),
  ('cloth', 127, 'Mint', 'Mtr', 22500, 30500),
  ('cloth', 128, 'Marvel', 'Mtr', 26000, 34000),
  ('cloth', 129, 'Moscow', 'Mtr', 27000, 35000),
  ('cloth', 130, 'Natura', 'Mtr', 38000, 46000),
  ('cloth', 131, 'Nova 54''', 'Mtr', 25500, 33500),
  ('cloth', 132, 'Nexa', 'Mtr', 20500, 28500),
  ('cloth', 133, 'New Dimout', 'Mtr', 17500, 25500),
  ('cloth', 134, 'Pure Blackout', 'Mtr', 32000, 40000),
  ('cloth', 135, 'Rolex', 'Mtr', 17500, 25500),
  ('cloth', 136, 'Rockford', 'Mtr', 17500, 25500),
  ('cloth', 137, 'Rubin', 'Mtr', 25500, 33500),
  ('cloth', 138, 'Ripple', 'Mtr', 27500, 35500),
  ('cloth', 139, 'Seltone', 'Mtr', 28000, 36000),
  ('cloth', 140, 'Sada Net', 'Mtr', 7300, 15300),
  ('cloth', 141, 'Soft Line', 'Mtr', 27000, 35000),
  ('cloth', 142, 'Senso 2329', 'Mtr', 33000, 41000),
  ('cloth', 143, 'Senso 200802', 'Mtr', 27500, 35500),
  ('cloth', 144, 'Senso 2325', 'Mtr', 26500, 34500),
  ('cloth', 145, 'Stone', 'Mtr', 24500, 32500),
  ('cloth', 146, 'Sun Stop', 'Mtr', 26000, 34000),
  ('cloth', 147, 'Sun Stop Net', 'Mtr', 16000, 24000),
  ('cloth', 148, 'Tosca', 'Mtr', 26000, 34000),
  ('cloth', 149, 'Tesla', 'Mtr', 19000, 27000),
  ('cloth', 150, 'Tibatian', 'Mtr', 33500, 41500);

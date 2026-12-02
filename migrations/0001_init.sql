-- Money is stored as whole minor units (paise) to avoid rounding errors.
-- Dates are stored as YYYY-MM-DD text.

CREATE TABLE settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  shop_name TEXT NOT NULL DEFAULT 'CurtainDesk',
  address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '9633189600',
  tax_id TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT '₹',
  -- Tax is off while tax_rate is 0
  tax_name TEXT NOT NULL DEFAULT 'GST',
  tax_rate REAL NOT NULL DEFAULT 0,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  bill_prefix TEXT NOT NULL DEFAULT '',
  quote_prefix TEXT NOT NULL DEFAULT '',
  -- Numbering continues from the shop's old paperwork
  bill_start INTEGER NOT NULL DEFAULT 1,
  quote_start INTEGER NOT NULL DEFAULT 1055,
  terms TEXT NOT NULL DEFAULT 'Thank you for doing business with us.'
);
INSERT INTO settings (id) VALUES (1);

CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  iterations INTEGER NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE customers (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  place TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Products and services the shop sells, each with its own unit and usual price
CREATE TABLE items (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  unit TEXT NOT NULL DEFAULT 'Nos.',
  rate INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);

-- Stage 1: an estimate. It is 'open' until the customer agrees, then 'confirmed'.
CREATE TABLE estimates (
  id INTEGER PRIMARY KEY,
  seq INTEGER NOT NULL UNIQUE,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  est_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'confirmed', 'cancelled')),
  subtotal INTEGER NOT NULL,
  discount INTEGER NOT NULL DEFAULT 0,
  tax_name TEXT NOT NULL DEFAULT '',
  tax_rate REAL NOT NULL DEFAULT 0,
  tax_amount INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX estimates_customer ON estimates(customer_id);
CREATE INDEX estimates_date ON estimates(est_date);

CREATE TABLE estimate_lines (
  id INTEGER PRIMARY KEY,
  estimate_id INTEGER NOT NULL REFERENCES estimates(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  description TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  qty REAL NOT NULL,
  unit TEXT NOT NULL DEFAULT '',
  rate INTEGER NOT NULL,
  amount INTEGER NOT NULL
);
CREATE INDEX estimate_lines_estimate ON estimate_lines(estimate_id);

-- Stage 2: one bill for each amount of money actually received against a confirmed estimate.
-- A bill is the shop's income on its date. Bills are cancelled, never deleted, so numbers have no gaps.
CREATE TABLE bills (
  id INTEGER PRIMARY KEY,
  seq INTEGER NOT NULL UNIQUE,
  estimate_id INTEGER NOT NULL REFERENCES estimates(id),
  bill_date TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL DEFAULT 'Cash',
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX bills_estimate ON bills(estimate_id);
CREATE INDEX bills_date ON bills(bill_date);

CREATE TABLE expenses (
  id INTEGER PRIMARY KEY,
  exp_date TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL CHECK (amount > 0)
);
CREATE INDEX expenses_date ON expenses(exp_date);

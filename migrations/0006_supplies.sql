-- Non-chemical supplies (towels, brushes, filters…): stock, every change as a move, and order requests.
CREATE TABLE IF NOT EXISTS supplies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'pcs',
  qty REAL NOT NULL DEFAULT 0 CHECK (qty >= 0),
  min_qty REAL NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS supply_moves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  supply_id INTEGER NOT NULL REFERENCES supplies (id) ON DELETE CASCADE,
  delta REAL NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  user_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS supply_moves_supply ON supply_moves (supply_id);
CREATE TABLE IF NOT EXISTS supply_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  supply_id INTEGER NOT NULL REFERENCES supplies (id) ON DELETE CASCADE,
  qty REAL NOT NULL CHECK (qty > 0),
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'ordered', 'received')),
  requested_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS supply_orders_status ON supply_orders (status);

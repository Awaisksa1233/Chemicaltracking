-- Inspections: a scored walk-through done when someone chooses to. A template lists what to rate;
-- an inspection is a copy of it, so editing the template later does not rewrite past results.
CREATE TABLE IF NOT EXISTS inspection_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS inspection_template_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  template_id INTEGER NOT NULL REFERENCES inspection_templates (id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  position INTEGER NOT NULL
);
-- submitted_at NULL means still being filled in. A submitted inspection is never changed.
CREATE TABLE IF NOT EXISTS inspections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  template_id INTEGER REFERENCES inspection_templates (id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  started_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  started_at TEXT NOT NULL,
  submitted_at TEXT
);
CREATE TABLE IF NOT EXISTS inspection_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  inspection_id INTEGER NOT NULL REFERENCES inspections (id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  result TEXT CHECK (result IN ('pass', 'fail', 'na')),
  note TEXT NOT NULL DEFAULT '',
  issue_id INTEGER REFERENCES issues (id) ON DELETE SET NULL,
  position INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS inspection_items_inspection ON inspection_items (inspection_id);

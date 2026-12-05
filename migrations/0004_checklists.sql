-- Checklists. A template says what to check; a run is one day's copy of it, with the wording
-- copied in so editing a template later does not rewrite past days.
CREATE TABLE IF NOT EXISTS checklist_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  shift TEXT NOT NULL DEFAULT 'any' CHECK (shift IN ('opening', 'closing', 'any')),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS template_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  template_id INTEGER NOT NULL REFERENCES checklist_templates (id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  requires_photo INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS checklist_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  template_id INTEGER NOT NULL REFERENCES checklist_templates (id) ON DELETE CASCADE,
  run_date TEXT NOT NULL,
  name TEXT NOT NULL,
  shift TEXT NOT NULL,
  completed_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  completed_at TEXT,
  UNIQUE (template_id, run_date)
);
CREATE INDEX IF NOT EXISTS runs_date ON checklist_runs (run_date);
CREATE TABLE IF NOT EXISTS run_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER NOT NULL REFERENCES checklist_runs (id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  requires_photo INTEGER NOT NULL DEFAULT 0,
  done INTEGER NOT NULL DEFAULT 0,
  done_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  done_at TEXT,
  note TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS run_items_run ON run_items (run_id);

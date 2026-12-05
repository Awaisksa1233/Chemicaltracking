-- One row holds the whole site's data. `version` rises on every change so that
-- two people saving at once cannot silently overwrite each other.
CREATE TABLE IF NOT EXISTS site_data (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  version INTEGER NOT NULL,
  json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

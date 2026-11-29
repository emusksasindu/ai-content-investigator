import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config } from "../config.js";

let db;

const SCHEMA_V3 = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS investigations (
  investigation_id TEXT PRIMARY KEY,
  query TEXT,
  target_platform TEXT NOT NULL DEFAULT 'facebook_marketplace',
  target_url TEXT,
  location TEXT,
  max_items INTEGER NOT NULL DEFAULT 10,
  status TEXT NOT NULL DEFAULT 'queued',
  progress_message TEXT,
  agent_run_id TEXT,
  summary TEXT,
  saved_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS publishers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_url TEXT UNIQUE,
  display_name TEXT,
  first_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS content_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  external_key TEXT NOT NULL UNIQUE,
  source_platform TEXT NOT NULL,
  source_url TEXT NOT NULL,
  content_type TEXT,
  first_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS investigation_findings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  investigation_id TEXT NOT NULL,
  content_item_id INTEGER NOT NULL,
  publisher_id INTEGER,
  title TEXT,
  headline TEXT,
  price_text TEXT,
  price_numeric REAL,
  currency TEXT,
  location TEXT,
  description TEXT,
  attributes_json TEXT NOT NULL DEFAULT '{}',
  was_skipped INTEGER NOT NULL DEFAULT 0,
  skip_reason TEXT,
  captured_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (investigation_id, content_item_id),
  FOREIGN KEY (investigation_id) REFERENCES investigations(investigation_id) ON DELETE CASCADE,
  FOREIGN KEY (content_item_id) REFERENCES content_items(id) ON DELETE CASCADE,
  FOREIGN KEY (publisher_id) REFERENCES publishers(id)
);

CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  finding_id INTEGER NOT NULL,
  method TEXT NOT NULL,
  detail TEXT,
  is_primary INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (finding_id) REFERENCES investigation_findings(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS finding_media (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  content_item_id INTEGER NOT NULL,
  investigation_id TEXT NOT NULL,
  source_url TEXT,
  local_path TEXT,
  media_type TEXT NOT NULL DEFAULT 'image',
  sort_order INTEGER NOT NULL DEFAULT 0,
  downloaded_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (content_item_id) REFERENCES content_items(id) ON DELETE CASCADE,
  FOREIGN KEY (investigation_id) REFERENCES investigations(investigation_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_inv_status_started ON investigations(status, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_findings_inv_captured ON investigation_findings(investigation_id, captured_at DESC);
CREATE INDEX IF NOT EXISTS idx_findings_inv_saved ON investigation_findings(investigation_id, was_skipped, captured_at DESC);
CREATE INDEX IF NOT EXISTS idx_content_external ON content_items(external_key);
CREATE INDEX IF NOT EXISTS idx_content_platform ON content_items(source_platform);
CREATE INDEX IF NOT EXISTS idx_findings_title ON investigation_findings(title);
CREATE INDEX IF NOT EXISTS idx_media_content_inv ON finding_media(content_item_id, investigation_id);
`;

function resetToV3(database) {
  const tables = [
    "finding_media", "contacts", "investigation_findings",
    "content_items", "publishers", "investigations", "schema_migrations",
    "listing_images", "investigation_listings", "listings", "vehicles",
    "sellers", "listings_legacy",
  ];
  database.exec("PRAGMA foreign_keys = OFF");
  for (const t of tables) {
    database.exec(`DROP TABLE IF EXISTS ${t}`);
  }
  database.exec("PRAGMA foreign_keys = ON");
  database.exec(SCHEMA_V3);
  database.prepare("INSERT INTO schema_migrations (version) VALUES (3)").run();
}

function runMigrations(database) {
  const versionRow = database.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name='schema_migrations'"
  ).get();
  const version = versionRow
    ? database.prepare("SELECT MAX(version) AS v FROM schema_migrations").get()?.v ?? 0
    : 0;

  const hasLegacy = database.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name='listings'"
  ).get();
  const hasOldFindings = database.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name='investigation_listings'"
  ).get();

  if (version < 3 || hasLegacy || hasOldFindings) {
    resetToV3(database);
    return;
  }

  database.exec(SCHEMA_V3);
  if (version < 3) {
    database.prepare("INSERT INTO schema_migrations (version) VALUES (3)").run();
  }
  migrateV4(database);
}

function migrateV4(database) {
  const cols = database.prepare("PRAGMA table_info(investigations)").all();
  if (!cols.some((c) => c.name === "location_radius_km")) {
    database.exec("ALTER TABLE investigations ADD COLUMN location_radius_km REAL NOT NULL DEFAULT 2");
  }
  const v = database.prepare("SELECT MAX(version) AS v FROM schema_migrations").get()?.v ?? 0;
  if (v < 4) {
    database.prepare("INSERT INTO schema_migrations (version) VALUES (4)").run();
  }
}

export function getDatabase() {
  if (db) return db;

  fs.mkdirSync(path.dirname(config.databasePath), { recursive: true });
  db = new DatabaseSync(config.databasePath);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  runMigrations(db);
  return db;
}

export function closeDatabase() {
  if (db) {
    db.close();
    db = undefined;
  }
}

export function wipeDatabase() {
  closeDatabase();
  const dbPath = config.databasePath;
  try {
    if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
    const wal = `${dbPath}-wal`;
    const shm = `${dbPath}-shm`;
    if (fs.existsSync(wal)) fs.unlinkSync(wal);
    if (fs.existsSync(shm)) fs.unlinkSync(shm);
  } catch (err) {
    if (err.code === "EBUSY") {
      const db = new DatabaseSync(dbPath);
      db.exec("PRAGMA writable_schema = ON");
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
      for (const { name } of tables) db.exec(`DROP TABLE IF EXISTS "${name}"`);
      db.exec("PRAGMA writable_schema = OFF");
      db.close();
    } else throw err;
  }
  const imagesDir = path.join(config.rootDir, "data", "images");
  if (fs.existsSync(imagesDir)) fs.rmSync(imagesDir, { recursive: true, force: true });
  return getDatabase();
}

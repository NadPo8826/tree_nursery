/** Bump with a migration step in applySchema when the schema changes. */
export const SCHEMA_VERSION = 2;

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS categories (
  slug TEXT PRIMARY KEY,
  name_he TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('tree','product')),
  intro_he TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  system TEXT CHECK (system IS NULL OR system = 'veterans')
);
CREATE TABLE IF NOT EXISTS items (
  slug TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('tree','product')),
  category_slug TEXT NOT NULL REFERENCES categories(slug) ON UPDATE CASCADE ON DELETE RESTRICT,
  name_he TEXT NOT NULL,
  description_he TEXT NOT NULL DEFAULT '',
  ai_notes_he TEXT NOT NULL DEFAULT '',
  photos TEXT NOT NULL DEFAULT '[]',
  availability TEXT NOT NULL CHECK (availability IN ('available','sold','hidden')),
  starred INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  promo_percent INTEGER CHECK (promo_percent IS NULL OR promo_percent BETWEEN 1 AND 70),
  promo_ends_on TEXT,
  spec_lines TEXT NOT NULL DEFAULT '[]',
  species_latin TEXT NOT NULL DEFAULT '',
  is_unique INTEGER NOT NULL DEFAULT 0,
  tag_code TEXT NOT NULL DEFAULT '',
  height_m REAL,
  trunk_cm REAL,
  age_years REAL,
  root_ball_kg REAL,
  requirements_he TEXT NOT NULL DEFAULT '',
  rev INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS items_category ON items(category_slug);
CREATE TABLE IF NOT EXISTS item_options (
  item_slug TEXT NOT NULL REFERENCES items(slug) ON UPDATE CASCADE ON DELETE CASCADE,
  id TEXT NOT NULL,
  label_he TEXT NOT NULL DEFAULT '',
  spec_he TEXT NOT NULL DEFAULT '',
  price INTEGER,
  sort INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (item_slug, id)
);
CREATE TABLE IF NOT EXISTS leads (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, status TEXT NOT NULL, json TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS leads_created ON leads(created_at);
CREATE TABLE IF NOT EXISTS reminders (id TEXT PRIMARY KEY, due_at TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS guides (slug TEXT PRIMARY KEY, sort INTEGER NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS projects (slug TEXT PRIMARY KEY, sort INTEGER NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS testimonials (id TEXT PRIMARY KEY, sort INTEGER NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS clients (id TEXT PRIMARY KEY, sort INTEGER NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS docs (key TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS telegram_log (id INTEGER PRIMARY KEY AUTOINCREMENT, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS telegram_convos (chat_id TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ai_feedback (key TEXT PRIMARY KEY, up INTEGER NOT NULL DEFAULT 0, down INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS analytics_paths (day TEXT NOT NULL, path TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (day, path));
CREATE TABLE IF NOT EXISTS analytics_visitors (day TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY (day, hash));
`;

-- Team PaSign initial schema (keep in sync with TABLES in server/utils/db.ts)
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  original_path TEXT NOT NULL,
  original_sha256 TEXT NOT NULL,
  page_count INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  final_path TEXT,
  final_sha256 TEXT,
  created_at TEXT NOT NULL,
  sent_at TEXT,
  completed_at TEXT
);
CREATE TABLE IF NOT EXISTS signers (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  token_hash TEXT UNIQUE,
  signed_at TEXT,
  ip TEXT,
  user_agent TEXT
);
CREATE TABLE IF NOT EXISTS fields (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  signer_id TEXT NOT NULL REFERENCES signers(id) ON DELETE CASCADE,
  page INTEGER NOT NULL,
  x DOUBLE PRECISION NOT NULL, y DOUBLE PRECISION NOT NULL,
  w DOUBLE PRECISION NOT NULL, h DOUBLE PRECISION NOT NULL,
  type TEXT NOT NULL,
  value TEXT,
  filled_at TEXT
);
CREATE TABLE IF NOT EXISTS saved_signatures (
  email TEXT NOT NULL,
  kind TEXT NOT NULL,
  png TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (email, kind)
);
CREATE TABLE IF NOT EXISTS events (
  id SERIAL PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  signer_id TEXT,
  type TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  at TEXT NOT NULL
);

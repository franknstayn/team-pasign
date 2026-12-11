-- Retryable finalization, PIN-protected saved signatures, login/PIN throttling
ALTER TABLE documents ADD COLUMN IF NOT EXISTS finalizing_at TEXT;
CREATE TABLE IF NOT EXISTS signature_pins (
  email TEXT PRIMARY KEY,
  pin_hash TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS throttle (
  key TEXT PRIMARY KEY,
  failures INTEGER NOT NULL DEFAULT 0,
  window_start TEXT NOT NULL,
  locked_until TEXT
);

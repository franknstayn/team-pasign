// Small async DB adapter: SQLite (node:sqlite) for local/Docker, Postgres (Netlify Database or any DATABASE_URL) when a URL is set.
// Queries use `?` placeholders; they are rewritten to $1, $2... for Postgres.
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

type Params = unknown[]
export interface Db {
  all<T = any>(sql: string, params?: Params): Promise<T[]>
  get<T = any>(sql: string, params?: Params): Promise<T | undefined>
  /** Returns the number of affected rows. */
  run(sql: string, params?: Params): Promise<number>
  /** Runs the statements atomically. */
  batch(statements: [string, Params?][]): Promise<void>
}

const TABLES = (pg: boolean) => `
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
    completed_at TEXT,
    finalizing_at TEXT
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
    x ${pg ? 'DOUBLE PRECISION' : 'REAL'} NOT NULL, y ${pg ? 'DOUBLE PRECISION' : 'REAL'} NOT NULL,
    w ${pg ? 'DOUBLE PRECISION' : 'REAL'} NOT NULL, h ${pg ? 'DOUBLE PRECISION' : 'REAL'} NOT NULL,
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
  CREATE TABLE IF NOT EXISTS events (
    id ${pg ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT'},
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    signer_id TEXT,
    type TEXT NOT NULL,
    ip TEXT,
    user_agent TEXT,
    at TEXT NOT NULL
  );`

export function dataDir() {
  return resolve(useRuntimeConfig().dataDir || './data')
}

/** Netlify Database sets NETLIFY_DB_URL; DATABASE_URL works for any other Postgres. */
export function databaseUrl() {
  return process.env.NETLIFY_DB_URL || process.env.DATABASE_URL || ''
}

// Column additions for databases created before they existed (Netlify gets these from migrations).
const PG_UPGRADES = ['ALTER TABLE documents ADD COLUMN IF NOT EXISTS finalizing_at TEXT']

// One 'viewed' event per signer, enforced by the database. Drops duplicates left by older versions first.
const ONE_VIEW_INDEX = [
  "DELETE FROM events WHERE type = 'viewed' AND id NOT IN (SELECT MIN(id) FROM events WHERE type = 'viewed' GROUP BY signer_id)",
  "CREATE UNIQUE INDEX IF NOT EXISTS events_one_view ON events (signer_id) WHERE type = 'viewed'"
]

async function createPostgres(url: string): Promise<Db> {
  const { getDatabase } = await import('@netlify/database')
  const { pool } = getDatabase({ connectionString: url })
  // `?` -> `$n`, leaving '...' string literals untouched. Postgres JSON operators (`?`, `?|`, `?&`)
  // can't be used in queries here; write them as functions (jsonb_exists etc.) instead.
  const toPg = (q: string) => { let i = 0; return q.replace(/'(?:[^']|'')*'|\?/g, m => m === '?' ? `$${++i}` : m) }
  const exec = async (q: string, p: Params = []) => await (pool as any).query(toPg(q), p) as { rows: any[]; rowCount: number | null }
  const query = async (q: string, p: Params = []) => (await exec(q, p)).rows
  // On Netlify the schema comes from netlify/database/migrations (applied on deploy).
  // For a plain DATABASE_URL, create the tables here.
  if (!process.env.NETLIFY_DB_URL) {
    for (const stmt of TABLES(true).split(';').map(s => s.trim()).filter(Boolean)) await query(stmt)
    for (const stmt of [...PG_UPGRADES, ...ONE_VIEW_INDEX]) await query(stmt)
  }
  return {
    all: (q, p) => query(q, p),
    get: async (q, p) => (await query(q, p))[0],
    run: async (q, p) => (await exec(q, p)).rowCount ?? 0,
    batch: async (stmts) => {
      const client = await (pool as any).connect()
      try {
        await client.query('BEGIN')
        for (const [q, p = []] of stmts) await client.query(toPg(q), p)
        await client.query('COMMIT')
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {})
        throw e
      } finally {
        client.release()
      }
    }
  }
}

async function createSqlite(): Promise<Db> {
  const { DatabaseSync } = await import('node:sqlite')
  mkdirSync(dataDir(), { recursive: true })
  const db = new DatabaseSync(join(dataDir(), 'app.db'))
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
  db.exec(TABLES(false))
  const hasColumn = (table: string, col: string) => (db.prepare(`PRAGMA table_info(${table})`).all() as any[]).some(c => c.name === col)
  if (!hasColumn('signers', 'position')) db.exec('ALTER TABLE signers ADD COLUMN position INTEGER NOT NULL DEFAULT 0')
  if (!hasColumn('documents', 'finalizing_at')) db.exec('ALTER TABLE documents ADD COLUMN finalizing_at TEXT')
  for (const stmt of ONE_VIEW_INDEX) db.exec(stmt)
  const args = (p: Params) => p as any[]
  return {
    all: async (q, p = []) => db.prepare(q).all(...args(p)) as any[],
    get: async (q, p = []) => db.prepare(q).get(...args(p)) as any,
    run: async (q, p = []) => Number(db.prepare(q).run(...args(p)).changes),
    batch: async (stmts) => {
      db.exec('BEGIN')
      try {
        for (const [q, p = []] of stmts) db.prepare(q).run(...args(p))
        db.exec('COMMIT')
      } catch (e) { db.exec('ROLLBACK'); throw e }
    }
  }
}

let _db: Promise<Db> | undefined
export function useDb(): Promise<Db> {
  if (!_db) {
    const url = databaseUrl()
    if (!url && useRuntimeConfig().fileStorage === 'netlify-blobs') {
      throw createError({ statusCode: 500, statusMessage: 'No database configured. Redeploy so Netlify provisions Netlify Database, or set DATABASE_URL.' })
    }
    _db = (url ? createPostgres(url) : createSqlite()).catch((e) => { _db = undefined; throw e })
  }
  return _db
}

export const now = () => new Date().toISOString()

export async function logEvent(documentId: string, type: string, event?: any, signerId?: string | null) {
  await (await useDb()).run('INSERT INTO events (document_id, signer_id, type, ip, user_agent, at) VALUES (?,?,?,?,?,?)', [
    documentId, signerId ?? null, type,
    event ? clientIp(event) : null,
    event ? (getRequestHeader(event, 'user-agent') ?? null) : null,
    now()
  ])
}

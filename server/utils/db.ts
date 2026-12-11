// Small async DB adapter: SQLite (node:sqlite) for local/Docker, Postgres (Neon / Netlify DB) when a database URL is set.
// Queries use `?` placeholders; they are rewritten to $1, $2... for Postgres.
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

type Params = unknown[]
export interface Db {
  all<T = any>(sql: string, params?: Params): Promise<T[]>
  get<T = any>(sql: string, params?: Params): Promise<T | undefined>
  run(sql: string, params?: Params): Promise<void>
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

export function databaseUrl() {
  return process.env.DATABASE_URL || process.env.NETLIFY_DATABASE_URL || ''
}

async function createPostgres(url: string): Promise<Db> {
  const { neon } = await import('@neondatabase/serverless')
  const sql = neon(url)
  const toPg = (q: string) => { let i = 0; return q.replace(/\?/g, () => `$${++i}`) }
  for (const stmt of TABLES(true).split(';').map(s => s.trim()).filter(Boolean)) await sql.query(stmt)
  return {
    all: async (q, p = []) => (await sql.query(toPg(q), p)) as any[],
    get: async (q, p = []) => ((await sql.query(toPg(q), p)) as any[])[0],
    run: async (q, p = []) => { await sql.query(toPg(q), p) },
    batch: async (stmts) => { await sql.transaction(stmts.map(([q, p = []]) => sql.query(toPg(q), p))) }
  }
}

async function createSqlite(): Promise<Db> {
  const { DatabaseSync } = await import('node:sqlite')
  mkdirSync(dataDir(), { recursive: true })
  const db = new DatabaseSync(join(dataDir(), 'app.db'))
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
  db.exec(TABLES(false))
  const cols = db.prepare('PRAGMA table_info(signers)').all() as any[]
  if (!cols.some(c => c.name === 'position')) db.exec('ALTER TABLE signers ADD COLUMN position INTEGER NOT NULL DEFAULT 0')
  const args = (p: Params) => p as any[]
  return {
    all: async (q, p = []) => db.prepare(q).all(...args(p)) as any[],
    get: async (q, p = []) => db.prepare(q).get(...args(p)) as any,
    run: async (q, p = []) => { db.prepare(q).run(...args(p)) },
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
      throw createError({ statusCode: 500, statusMessage: 'No database configured. Run `netlify db init` or set DATABASE_URL.' })
    }
    _db = (url ? createPostgres(url) : createSqlite()).catch((e) => { _db = undefined; throw e })
  }
  return _db
}

export const now = () => new Date().toISOString()

export async function logEvent(documentId: string, type: string, event?: any, signerId?: string | null) {
  await (await useDb()).run('INSERT INTO events (document_id, signer_id, type, ip, user_agent, at) VALUES (?,?,?,?,?,?)', [
    documentId, signerId ?? null, type,
    event ? (getRequestIP(event, { xForwardedFor: true }) ?? null) : null,
    event ? (getRequestHeader(event, 'user-agent') ?? null) : null,
    now()
  ])
}

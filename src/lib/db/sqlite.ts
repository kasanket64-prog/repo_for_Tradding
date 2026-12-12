import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const globalForDb = globalThis as typeof globalThis & {
  __orderblockDb?: DatabaseSync;
  __orderblockDbPath?: string;
};

export function resolveDbPath(overridePath?: string): string {
  if (overridePath) return overridePath;
  if (process.env.ORDERBLOCK_DB_PATH) return process.env.ORDERBLOCK_DB_PATH;
  const isServerless =
    process.env.NETLIFY === 'true' ||
    Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME) ||
    Boolean(process.env.VERCEL);
  if (isServerless) {
    return path.join(os.tmpdir(), 'orderblock.sqlite');
  }
  return path.join(process.cwd(), 'data', 'orderblock.sqlite');
}

export function initSchema(db: DatabaseSync, isMemory = false): void {
  if (!isMemory) {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      tier TEXT NOT NULL DEFAULT 'free',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT UNIQUE NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS watchlists (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      symbol TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, symbol)
    );

    CREATE TABLE IF NOT EXISTS paper_positions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      symbol TEXT NOT NULL,
      contract_symbol TEXT NOT NULL,
      option_type TEXT NOT NULL,
      strike REAL NOT NULL,
      expiry TEXT NOT NULL,
      expiry_label TEXT NOT NULL,
      lots INTEGER NOT NULL,
      lot_size INTEGER NOT NULL,
      quantity INTEGER NOT NULL,
      side TEXT NOT NULL,
      entry_ask REAL NOT NULL,
      entry_bid REAL NOT NULL,
      entry_spread_cost REAL NOT NULL,
      entry_spot REAL NOT NULL,
      stock_invalidation REAL NOT NULL,
      stock_target REAL NOT NULL,
      stock_setup_direction TEXT NOT NULL,
      opened_at INTEGER NOT NULL,
      status TEXT NOT NULL,
      exit_bid REAL,
      closed_at INTEGER,
      realized_pnl REAL,
      close_reason TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_paper_positions_user_opened
      ON paper_positions(user_id, opened_at DESC);

    CREATE TABLE IF NOT EXISTS backtest_runs (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      symbol TEXT NOT NULL,
      timeframe TEXT NOT NULL,
      data_source TEXT NOT NULL,
      bars_tested INTEGER NOT NULL,
      total_trades INTEGER NOT NULL,
      win_rate_pct REAL NOT NULL,
      profit_factor REAL NOT NULL,
      net_return_pct REAL NOT NULL,
      max_drawdown_pct REAL NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_backtest_runs_created
      ON backtest_runs(created_at DESC);

    CREATE TABLE IF NOT EXISTS alert_rules (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      symbol TEXT NOT NULL,
      timeframe TEXT NOT NULL,
      event_kind TEXT NOT NULL,
      direction TEXT NOT NULL,
      min_strength INTEGER NOT NULL DEFAULT 60,
      channel TEXT NOT NULL,
      destination TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      last_triggered_at INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_alert_rules_user_created
      ON alert_rules(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS alert_deliveries (
      id TEXT PRIMARY KEY,
      rule_id TEXT NOT NULL REFERENCES alert_rules(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      symbol TEXT NOT NULL,
      event_kind TEXT NOT NULL,
      channel TEXT NOT NULL,
      status TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_alert_deliveries_user_created
      ON alert_deliveries(user_id, created_at DESC);
  `);
}

export function getDb(overridePath?: string): DatabaseSync {
  const targetPath = resolveDbPath(overridePath);

  if (
    overridePath === undefined &&
    globalForDb.__orderblockDb &&
    globalForDb.__orderblockDbPath === targetPath
  ) {
    return globalForDb.__orderblockDb;
  }

  const isMemory = targetPath === ':memory:';
  if (!isMemory) {
    const parentDir = path.dirname(targetPath);
    if (parentDir && parentDir !== '.') {
      fs.mkdirSync(parentDir, { recursive: true });
    }
  }

  const db = new DatabaseSync(targetPath);
  initSchema(db, isMemory);

  if (overridePath === undefined) {
    if (globalForDb.__orderblockDb && globalForDb.__orderblockDb !== db) {
      try {
        globalForDb.__orderblockDb.close();
      } catch {
        // Ignore close errors during singleton replacement
      }
    }
    globalForDb.__orderblockDb = db;
    globalForDb.__orderblockDbPath = targetPath;
  }

  return db;
}

export function resetDbForTests(): void {
  if (globalForDb.__orderblockDb) {
    try {
      globalForDb.__orderblockDb.close();
    } catch {
      // Ignore close error if already closed
    }
  }
  globalForDb.__orderblockDb = undefined;
  globalForDb.__orderblockDbPath = undefined;
}

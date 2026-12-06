import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
} from '../shared/types.ts';

let dbInstance: DatabaseSync | null = null;

export function getDefaultDbPath(): string {
  const dataDir = path.resolve(process.cwd(), 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return path.join(dataDir, 'smartspend.db');
}

export function initDatabase(dbPath: string = getDefaultDbPath()): DatabaseSync {
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      opening_balance_minor INTEGER NOT NULL DEFAULT 0,
      opening_balance_currency TEXT NOT NULL DEFAULT 'INR' CHECK (opening_balance_currency IN ('INR', 'USD')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_preferences (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      preferred_currency TEXT NOT NULL DEFAULT 'INR' CHECK (preferred_currency IN ('INR', 'USD')),
      theme TEXT NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark')),
      notify_budget_75 INTEGER NOT NULL DEFAULT 1,
      notify_budget_90 INTEGER NOT NULL DEFAULT 1,
      notify_budget_100 INTEGER NOT NULL DEFAULT 1,
      notify_unusual_spend INTEGER NOT NULL DEFAULT 1,
      notify_savings_milestone INTEGER NOT NULL DEFAULT 1,
      notify_monthly_summary INTEGER NOT NULL DEFAULT 1,
      onboarding_completed INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
      name TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT 'Tag',
      color TEXT NOT NULL DEFAULT '#64748b',
      is_default INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      UNIQUE (user_id, type, name)
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK (type IN ('income', 'expense', 'transfer')),
      title TEXT NOT NULL,
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      category_name TEXT NOT NULL,
      amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
      currency TEXT NOT NULL CHECK (currency IN ('INR', 'USD')),
      transaction_date TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      idempotency_key TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (user_id, idempotency_key)
    );

    CREATE INDEX IF NOT EXISTS idx_transactions_user_date
      ON transactions (user_id, transaction_date DESC);

    CREATE TABLE IF NOT EXISTS monthly_budgets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      year INTEGER NOT NULL CHECK (year BETWEEN 2000 AND 2100),
      month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
      overall_limit_minor INTEGER NOT NULL CHECK (overall_limit_minor >= 0),
      currency TEXT NOT NULL CHECK (currency IN ('INR', 'USD')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (user_id, year, month)
    );

    CREATE TABLE IF NOT EXISTS category_budgets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      year INTEGER NOT NULL CHECK (year BETWEEN 2000 AND 2100),
      month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
      category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
      limit_minor INTEGER NOT NULL CHECK (limit_minor >= 0),
      currency TEXT NOT NULL CHECK (currency IN ('INR', 'USD')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (user_id, year, month, category_id)
    );

    CREATE TABLE IF NOT EXISTS savings_goals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category_tag TEXT NOT NULL DEFAULT 'Personal Savings',
      target_amount_minor INTEGER NOT NULL CHECK (target_amount_minor > 0),
      saved_amount_minor INTEGER NOT NULL DEFAULT 0 CHECK (saved_amount_minor >= 0),
      currency TEXT NOT NULL CHECK (currency IN ('INR', 'USD')),
      target_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS savings_contributions (
      id TEXT PRIMARY KEY,
      goal_id TEXT NOT NULL REFERENCES savings_goals(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL CHECK (currency IN ('INR', 'USD')),
      contribution_date TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      dedupe_key TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'success', 'warning', 'danger')),
      is_read INTEGER NOT NULL DEFAULT 0,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      UNIQUE (user_id, dedupe_key)
    );

    CREATE TABLE IF NOT EXISTS fx_rates (
      id TEXT PRIMARY KEY,
      base_currency TEXT NOT NULL,
      quote_currency TEXT NOT NULL,
      rate REAL NOT NULL,
      source TEXT NOT NULL,
      fetched_at TEXT NOT NULL,
      UNIQUE (base_currency, quote_currency)
    );
  `);

  // Ensure baseline FX rate exists so offline/local mode works deterministically
  const existingFx = db
    .prepare('SELECT id FROM fx_rates WHERE base_currency = ? AND quote_currency = ?')
    .get('USD', 'INR');
  if (!existingFx) {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO fx_rates (id, base_currency, quote_currency, rate, source, fetched_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(crypto.randomUUID(), 'USD', 'INR', 84.5, 'Reference Fallback Cache', now);
  }

  dbInstance = db;
  return db;
}

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    return initDatabase();
  }
  return dbInstance;
}

export function setDbForTesting(db: DatabaseSync | null): void {
  dbInstance = db;
}

export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback error when already closed
    }
    throw err;
  }
}

export function seedDefaultCategoriesForUser(db: DatabaseSync, userId: string): void {
  const now = new Date().toISOString();
  const insert = db.prepare(
    `INSERT OR IGNORE INTO categories (id, user_id, type, name, icon, color, is_default, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
  );

  for (const cat of DEFAULT_INCOME_CATEGORIES) {
    insert.run(crypto.randomUUID(), userId, 'income', cat.name, cat.icon, cat.color, now);
  }
  for (const cat of DEFAULT_EXPENSE_CATEGORIES) {
    insert.run(crypto.randomUUID(), userId, 'expense', cat.name, cat.icon, cat.color, now);
  }
}

import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { getDb } from './db.ts';
import type { AuthUserState, CurrencyCode, ThemeMode } from '../shared/types.ts';

export const SESSION_COOKIE_NAME = 'smartspend_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;

export interface AuthenticatedRequest extends Request {
  auth?: {
    userId: string;
    sessionId: string;
  };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function createSession(db: DatabaseSync, userId: string): { token: string; expiresAt: string } {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  db.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(crypto.randomUUID(), userId, tokenHash, expiresAt, now.toISOString());

  return { token: rawToken, expiresAt };
}

export function revokeSessionByToken(db: DatabaseSync, rawToken: string): void {
  const tokenHash = hashToken(rawToken);
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function setSessionCookie(res: Response, token: string, expiresAt: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    expires: new Date(expiresAt),
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  });
}

export function createPasswordResetToken(db: DatabaseSync, userId: string): { rawToken: string; expiresAt: string } {
  const now = new Date();
  // Invalidate previous active tokens for this user
  db.prepare(
    `UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL`
  ).run(now.toISOString(), userId);

  const rawToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(now.getTime() + RESET_TOKEN_TTL_MS).toISOString();

  db.prepare(
    `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, used_at, created_at)
     VALUES (?, ?, ?, ?, NULL, ?)`
  ).run(crypto.randomUUID(), userId, tokenHash, expiresAt, now.toISOString());

  return { rawToken, expiresAt };
}

export function getAuthUserState(db: DatabaseSync, userId: string): AuthUserState | null {
  const userRow = db
    .prepare(
      `SELECT id, name, email, opening_balance_minor, opening_balance_currency, created_at
       FROM users WHERE id = ?`
    )
    .get(userId) as
    | {
        id: string;
        name: string;
        email: string;
        opening_balance_minor: number;
        opening_balance_currency: CurrencyCode;
        created_at: string;
      }
    | undefined;

  if (!userRow) return null;

  const prefRow = db
    .prepare(
      `SELECT preferred_currency, theme, notify_budget_75, notify_budget_90, notify_budget_100,
              notify_unusual_spend, notify_savings_milestone, notify_monthly_summary, onboarding_completed
       FROM user_preferences WHERE user_id = ?`
    )
    .get(userId) as
    | {
        preferred_currency: CurrencyCode;
        theme: ThemeMode;
        notify_budget_75: number;
        notify_budget_90: number;
        notify_budget_100: number;
        notify_unusual_spend: number;
        notify_savings_milestone: number;
        notify_monthly_summary: number;
        onboarding_completed: number;
      }
    | undefined;

  return {
    user: {
      id: userRow.id,
      name: userRow.name,
      email: userRow.email,
      openingBalanceMinor: userRow.opening_balance_minor,
      openingBalanceCurrency: userRow.opening_balance_currency,
      createdAt: userRow.created_at,
    },
    preferences: {
      preferredCurrency: prefRow?.preferred_currency ?? 'INR',
      theme: prefRow?.theme ?? 'light',
      notifyBudget75: Boolean(prefRow?.notify_budget_75 ?? 1),
      notifyBudget90: Boolean(prefRow?.notify_budget_90 ?? 1),
      notifyBudget100: Boolean(prefRow?.notify_budget_100 ?? 1),
      notifyUnusualSpend: Boolean(prefRow?.notify_unusual_spend ?? 1),
      notifySavingsMilestone: Boolean(prefRow?.notify_savings_milestone ?? 1),
      notifyMonthlySummary: Boolean(prefRow?.notify_monthly_summary ?? 1),
      onboardingCompleted: Boolean(prefRow?.onboarding_completed ?? 1),
    },
  };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = req.cookies?.[SESSION_COOKIE_NAME];
  if (!token || typeof token !== 'string') {
    res.status(401).json({ error: 'Authentication required. Please log in.' });
    return;
  }

  const db = getDb();
  const tokenHash = hashToken(token);
  const nowIso = new Date().toISOString();

  const session = db
    .prepare(
      `SELECT s.id, s.user_id, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as { id: string; user_id: string; expires_at: string } | undefined;

  if (!session || session.expires_at <= nowIso) {
    if (session) {
      db.prepare('DELETE FROM sessions WHERE id = ?').run(session.id);
    }
    clearSessionCookie(res);
    res.status(401).json({ error: 'Your session has expired. Please log in again.' });
    return;
  }

  req.auth = {
    userId: session.user_id,
    sessionId: session.id,
  };
  next();
}

// Lightweight sliding-window rate limiter for auth endpoints
const rateLimitBuckets = new Map<string, number[]>();

export function authRateLimiter(maxRequests = 40, windowMs = 60_000) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (process.env.NODE_ENV === 'test') {
      next();
      return;
    }
    const key = `${req.ip ?? 'local'}:${req.path}`;
    const now = Date.now();
    const history = (rateLimitBuckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
    if (history.length >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });
      return;
    }
    history.push(now);
    rateLimitBuckets.set(key, history);
    next();
  };
}

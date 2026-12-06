import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  authRateLimiter,
  clearSessionCookie,
  createPasswordResetToken,
  createSession,
  getAuthUserState,
  hashPassword,
  hashToken,
  requireAuth,
  revokeSessionByToken,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  verifyPassword,
  type AuthenticatedRequest,
} from '../auth.ts';
import { getDb, seedDefaultCategoriesForUser, withTransaction } from '../db.ts';
import { getLatestFxRate } from '../fx.ts';

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Please provide a valid email address').max(150),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  preferredCurrency: z.enum(['INR', 'USD']).default('INR'),
  openingBalanceMinor: z.number().int().min(0).max(100_000_000_000).default(0),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

const forgotSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address'),
});

const resetSchema = z.object({
  token: z.string().trim().min(10, 'Invalid reset token'),
  newPassword: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

router.post('/register', authRateLimiter(30, 60_000), async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid registration data' });
    return;
  }

  const db = getDb();
  const normalizedEmail = parsed.data.email.toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const userId = crypto.randomUUID();
  const now = new Date().toISOString();
  const passwordHash = hashPassword(parsed.data.password);

  withTransaction(db, () => {
    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, opening_balance_minor, opening_balance_currency, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      userId,
      parsed.data.name,
      normalizedEmail,
      passwordHash,
      parsed.data.openingBalanceMinor,
      parsed.data.preferredCurrency,
      now,
      now
    );

    db.prepare(
      `INSERT INTO user_preferences
       (user_id, preferred_currency, theme, notify_budget_75, notify_budget_90, notify_budget_100,
        notify_unusual_spend, notify_savings_milestone, notify_monthly_summary, onboarding_completed, updated_at)
       VALUES (?, ?, 'light', 1, 1, 1, 1, 1, 1, 1, ?)`
    ).run(userId, parsed.data.preferredCurrency, now);

    seedDefaultCategoriesForUser(db, userId);
  });

  const session = createSession(db, userId);
  setSessionCookie(res, session.token, session.expiresAt);
  const authState = getAuthUserState(db, userId);
  const fxInfo = await getLatestFxRate(db);

  res.status(201).json({ ...authState, fxInfo });
});

router.post('/login', authRateLimiter(40, 60_000), async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid credentials' });
    return;
  }

  const db = getDb();
  const normalizedEmail = parsed.data.email.toLowerCase();
  const userRow = db
    .prepare('SELECT id, password_hash FROM users WHERE email = ?')
    .get(normalizedEmail) as { id: string; password_hash: string } | undefined;

  if (!userRow || !verifyPassword(parsed.data.password, userRow.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const session = createSession(db, userRow.id);
  setSessionCookie(res, session.token, session.expiresAt);
  const authState = getAuthUserState(db, userRow.id);
  const fxInfo = await getLatestFxRate(db);

  res.json({ ...authState, fxInfo });
});

router.post('/logout', (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE_NAME];
  if (token && typeof token === 'string') {
    revokeSessionByToken(getDb(), token);
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const authState = getAuthUserState(db, req.auth!.userId);
  if (!authState) {
    clearSessionCookie(res);
    res.status(401).json({ error: 'Account not found.' });
    return;
  }
  const fxInfo = await getLatestFxRate(db);
  res.json({ ...authState, fxInfo });
});

router.post('/forgot-password', authRateLimiter(15, 60_000), (req, res) => {
  const parsed = forgotSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid email address' });
    return;
  }

  const db = getDb();
  const normalizedEmail = parsed.data.email.toLowerCase();
  const userRow = db
    .prepare('SELECT id, email FROM users WHERE email = ?')
    .get(normalizedEmail) as { id: string; email: string } | undefined;

  let devResetToken: string | undefined;
  if (userRow) {
    const created = createPasswordResetToken(db, userRow.id);
    if (process.env.NODE_ENV !== 'production' && !process.env.SMTP_HOST) {
      devResetToken = created.rawToken;
    }
  }

  res.json({
    ok: true,
    message:
      'If an account exists for that email address, a password reset link has been generated (valid for 30 minutes).',
    ...(devResetToken ? { devResetToken } : {}),
  });
});

router.post('/reset-password', authRateLimiter(20, 60_000), (req, res) => {
  const parsed = resetSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid reset request' });
    return;
  }

  const db = getDb();
  const tokenHash = hashToken(parsed.data.token);
  const nowIso = new Date().toISOString();

  const row = db
    .prepare(
      `SELECT id, user_id, expires_at, used_at
       FROM password_reset_tokens
       WHERE token_hash = ?`
    )
    .get(tokenHash) as
    | { id: string; user_id: string; expires_at: string; used_at: string | null }
    | undefined;

  if (!row || row.used_at !== null || row.expires_at <= nowIso) {
    res.status(400).json({ error: 'Reset token is invalid or has expired.' });
    return;
  }

  const newHash = hashPassword(parsed.data.newPassword);

  withTransaction(db, () => {
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      newHash,
      nowIso,
      row.user_id
    );
    db.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE id = ?').run(nowIso, row.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.user_id);
  });

  clearSessionCookie(res);
  res.json({ ok: true, message: 'Password updated successfully. You can now log in.' });
});

export default router;

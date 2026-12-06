import { Router } from 'express';
import { z } from 'zod';
import {
  getAuthUserState,
  hashPassword,
  requireAuth,
  verifyPassword,
  type AuthenticatedRequest,
} from '../auth.ts';
import { getDb, withTransaction } from '../db.ts';
import { getLatestFxRate } from '../fx.ts';

const router = Router();
router.use(requireAuth);

const profileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Valid email is required').max(150),
  openingBalanceMinor: z.number().int().min(0).max(100_000_000_000),
  openingBalanceCurrency: z.enum(['INR', 'USD']),
});

const preferencesSchema = z.object({
  preferredCurrency: z.enum(['INR', 'USD']).optional(),
  theme: z.enum(['light', 'dark']).optional(),
  notifyBudget75: z.boolean().optional(),
  notifyBudget90: z.boolean().optional(),
  notifyBudget100: z.boolean().optional(),
  notifyUnusualSpend: z.boolean().optional(),
  notifySavingsMilestone: z.boolean().optional(),
  notifyMonthlySummary: z.boolean().optional(),
  onboardingCompleted: z.boolean().optional(),
});

const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
});

router.put('/profile', async (req: AuthenticatedRequest, res) => {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile data' });
    return;
  }

  const db = getDb();
  const userId = req.auth!.userId;
  const normalizedEmail = parsed.data.email.toLowerCase();

  const duplicate = db
    .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
    .get(normalizedEmail, userId);

  if (duplicate) {
    res.status(409).json({ error: 'Another account already uses this email address.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE users
     SET name = ?, email = ?, opening_balance_minor = ?, opening_balance_currency = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    parsed.data.name,
    normalizedEmail,
    parsed.data.openingBalanceMinor,
    parsed.data.openingBalanceCurrency,
    now,
    userId
  );

  const authState = getAuthUserState(db, userId);
  const fxInfo = await getLatestFxRate(db);
  res.json({ ...authState, fxInfo });
});

router.put('/preferences', async (req: AuthenticatedRequest, res) => {
  const parsed = preferencesSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid preferences' });
    return;
  }

  const db = getDb();
  const userId = req.auth!.userId;
  const current = getAuthUserState(db, userId);
  if (!current) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const next = { ...current.preferences, ...parsed.data };
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE user_preferences
     SET preferred_currency = ?, theme = ?, notify_budget_75 = ?, notify_budget_90 = ?,
         notify_budget_100 = ?, notify_unusual_spend = ?, notify_savings_milestone = ?,
         notify_monthly_summary = ?, onboarding_completed = ?, updated_at = ?
     WHERE user_id = ?`
  ).run(
    next.preferredCurrency,
    next.theme,
    next.notifyBudget75 ? 1 : 0,
    next.notifyBudget90 ? 1 : 0,
    next.notifyBudget100 ? 1 : 0,
    next.notifyUnusualSpend ? 1 : 0,
    next.notifySavingsMilestone ? 1 : 0,
    next.notifyMonthlySummary ? 1 : 0,
    next.onboardingCompleted ? 1 : 0,
    now,
    userId
  );

  const authState = getAuthUserState(db, userId);
  const fxInfo = await getLatestFxRate(db);
  res.json({ ...authState, fxInfo });
});

router.put('/password', (req: AuthenticatedRequest, res) => {
  const parsed = passwordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid password input' });
    return;
  }

  const db = getDb();
  const userId = req.auth!.userId;
  const userRow = db
    .prepare('SELECT password_hash FROM users WHERE id = ?')
    .get(userId) as { password_hash: string } | undefined;

  if (!userRow || !verifyPassword(parsed.data.currentPassword, userRow.password_hash)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }

  const now = new Date().toISOString();
  const newHash = hashPassword(parsed.data.newPassword);

  withTransaction(db, () => {
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      newHash,
      now,
      userId
    );
    // Revoke other sessions while preserving the current active session
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(
      userId,
      req.auth!.sessionId
    );
  });

  res.json({ ok: true, message: 'Password updated successfully.' });
});

router.post('/fx/refresh', async (_req, res) => {
  const db = getDb();
  const fxInfo = await getLatestFxRate(db, true);
  res.json({ fxInfo });
});

export default router;

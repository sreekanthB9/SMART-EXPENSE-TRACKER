import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../auth.ts';
import { getDb, withTransaction } from '../db.ts';
import { computeSavingsGoals } from '../finance.ts';
import { convertMinor, getLatestFxRate } from '../fx.ts';
import { evaluateUserNotifications } from '../notifications.ts';
import type { CurrencyCode } from '../../shared/types.ts';

const router = Router();
router.use(requireAuth);

const createGoalSchema = z.object({
  title: z.string().trim().min(2, 'Goal title is required').max(100),
  categoryTag: z.string().trim().min(1).max(60).default('Personal Savings'),
  targetAmountMinor: z.number().int().positive('Target amount must be greater than zero').max(100_000_000_000),
  savedAmountMinor: z.number().int().min(0).max(100_000_000_000).default(0),
  currency: z.enum(['INR', 'USD']),
  targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Target date must be YYYY-MM-DD'),
});

const updateGoalSchema = z.object({
  title: z.string().trim().min(2).max(100),
  categoryTag: z.string().trim().min(1).max(60),
  targetAmountMinor: z.number().int().positive().max(100_000_000_000),
  targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(['active', 'completed']).optional(),
});

const contributionSchema = z.object({
  amountMinor: z.number().int().refine((v) => v !== 0, 'Contribution amount cannot be zero'),
  currency: z.enum(['INR', 'USD']),
  contributionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  note: z.string().trim().max(240).default(''),
});

router.get('/', async (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const fxInfo = await getLatestFxRate(db);
  const goals = computeSavingsGoals(db, req.auth!.userId, fxInfo);
  res.json({ goals });
});

router.post('/', async (req: AuthenticatedRequest, res) => {
  const parsed = createGoalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid goal data' });
    return;
  }

  const db = getDb();
  const userId = req.auth!.userId;
  const now = new Date().toISOString();
  const goalId = crypto.randomUUID();
  const status =
    parsed.data.savedAmountMinor >= parsed.data.targetAmountMinor ? 'completed' : 'active';

  withTransaction(db, () => {
    db.prepare(
      `INSERT INTO savings_goals
       (id, user_id, title, category_tag, target_amount_minor, saved_amount_minor, currency, target_date, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      goalId,
      userId,
      parsed.data.title,
      parsed.data.categoryTag,
      parsed.data.targetAmountMinor,
      parsed.data.savedAmountMinor,
      parsed.data.currency,
      parsed.data.targetDate,
      status,
      now,
      now
    );

    if (parsed.data.savedAmountMinor > 0) {
      db.prepare(
        `INSERT INTO savings_contributions (id, goal_id, user_id, amount_minor, currency, contribution_date, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        goalId,
        userId,
        parsed.data.savedAmountMinor,
        parsed.data.currency,
        now.slice(0, 10),
        'Initial saved amount',
        now
      );
    }
  });

  const fxInfo = await getLatestFxRate(db);
  const d = new Date();
  evaluateUserNotifications(db, userId, d.getFullYear(), d.getMonth() + 1, fxInfo);
  const goals = computeSavingsGoals(db, userId, fxInfo);
  res.status(201).json({ goal: goals.find((g) => g.id === goalId), goals });
});

router.put('/:id', async (req: AuthenticatedRequest, res) => {
  const parsed = updateGoalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid goal update' });
    return;
  }

  const db = getDb();
  const userId = req.auth!.userId;
  const goalId = String(req.params.id);
  const existing = db
    .prepare('SELECT id, saved_amount_minor, status FROM savings_goals WHERE id = ? AND user_id = ?')
    .get(goalId, userId) as
    | { id: string; saved_amount_minor: number; status: 'active' | 'completed' }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Savings goal not found.' });
    return;
  }

  const nextStatus =
    parsed.data.status ??
    (existing.saved_amount_minor >= parsed.data.targetAmountMinor ? 'completed' : 'active');
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE savings_goals
     SET title = ?, category_tag = ?, target_amount_minor = ?, target_date = ?, status = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    parsed.data.title,
    parsed.data.categoryTag,
    parsed.data.targetAmountMinor,
    parsed.data.targetDate,
    nextStatus,
    now,
    goalId,
    userId
  );

  const fxInfo = await getLatestFxRate(db);
  const goals = computeSavingsGoals(db, userId, fxInfo);
  res.json({ goal: goals.find((g) => g.id === goalId), goals });
});

router.post('/:id/contributions', async (req: AuthenticatedRequest, res) => {
  const parsed = contributionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid contribution' });
    return;
  }

  const db = getDb();
  const userId = req.auth!.userId;
  const goalId = String(req.params.id);
  const goal = db
    .prepare(
      `SELECT id, target_amount_minor, saved_amount_minor, currency
       FROM savings_goals WHERE id = ? AND user_id = ?`
    )
    .get(goalId, userId) as
    | {
        id: string;
        target_amount_minor: number;
        saved_amount_minor: number;
        currency: CurrencyCode;
      }
    | undefined;

  if (!goal) {
    res.status(404).json({ error: 'Savings goal not found.' });
    return;
  }

  const fxInfo = await getLatestFxRate(db);
  const deltaInGoalCurrency = convertMinor(
    parsed.data.amountMinor,
    parsed.data.currency,
    goal.currency,
    fxInfo
  ).convertedMinor;

  const updatedSaved = Math.max(0, goal.saved_amount_minor + deltaInGoalCurrency);
  const nextStatus = updatedSaved >= goal.target_amount_minor ? 'completed' : 'active';
  const now = new Date().toISOString();

  withTransaction(db, () => {
    db.prepare(
      `INSERT INTO savings_contributions (id, goal_id, user_id, amount_minor, currency, contribution_date, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      goal.id,
      userId,
      parsed.data.amountMinor,
      parsed.data.currency,
      parsed.data.contributionDate,
      parsed.data.note,
      now
    );

    db.prepare(
      `UPDATE savings_goals
       SET saved_amount_minor = ?, status = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`
    ).run(updatedSaved, nextStatus, now, goal.id, userId);
  });

  const d = new Date();
  evaluateUserNotifications(db, userId, d.getFullYear(), d.getMonth() + 1, fxInfo);
  const goals = computeSavingsGoals(db, userId, fxInfo);
  res.json({ goal: goals.find((g) => g.id === goal.id), goals });
});

router.delete('/:id', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const result = db
    .prepare('DELETE FROM savings_goals WHERE id = ? AND user_id = ?')
    .run(String(req.params.id), req.auth!.userId);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Savings goal not found.' });
    return;
  }

  res.json({ ok: true });
});

export default router;

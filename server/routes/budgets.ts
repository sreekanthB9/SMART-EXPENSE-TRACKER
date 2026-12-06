import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../auth.ts';
import { getDb, withTransaction } from '../db.ts';
import { computeBudgetSummary, getPreviousMonth } from '../finance.ts';
import { getLatestFxRate } from '../fx.ts';
import { evaluateUserNotifications } from '../notifications.ts';

const router = Router();
router.use(requireAuth);

const overallBudgetSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12),
  limitMinor: z.number().int().min(0).max(100_000_000_000),
  currency: z.enum(['INR', 'USD']),
});

const categoryBudgetSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12),
  categoryId: z.string().trim().min(1),
  limitMinor: z.number().int().min(0).max(100_000_000_000),
  currency: z.enum(['INR', 'USD']),
});

const copyBudgetSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12),
});

router.get('/', async (req: AuthenticatedRequest, res) => {
  const now = new Date();
  const year = Number(req.query.year) || now.getFullYear();
  const month = Number(req.query.month) || now.getMonth() + 1;
  const db = getDb();
  const fxInfo = await getLatestFxRate(db);
  const summary = computeBudgetSummary(db, req.auth!.userId, year, month, fxInfo);
  res.json(summary);
});

router.put('/overall', async (req: AuthenticatedRequest, res) => {
  const parsed = overallBudgetSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid budget data' });
    return;
  }

  const db = getDb();
  const userId = req.auth!.userId;
  const now = new Date().toISOString();

  if (parsed.data.limitMinor === 0) {
    db.prepare('DELETE FROM monthly_budgets WHERE user_id = ? AND year = ? AND month = ?').run(
      userId,
      parsed.data.year,
      parsed.data.month
    );
  } else {
    db.prepare(
      `INSERT INTO monthly_budgets (id, user_id, year, month, overall_limit_minor, currency, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id, year, month)
       DO UPDATE SET overall_limit_minor = excluded.overall_limit_minor,
                     currency = excluded.currency,
                     updated_at = excluded.updated_at`
    ).run(
      crypto.randomUUID(),
      userId,
      parsed.data.year,
      parsed.data.month,
      parsed.data.limitMinor,
      parsed.data.currency,
      now,
      now
    );
  }

  const fxInfo = await getLatestFxRate(db);
  evaluateUserNotifications(db, userId, parsed.data.year, parsed.data.month, fxInfo);
  const summary = computeBudgetSummary(db, userId, parsed.data.year, parsed.data.month, fxInfo);
  res.json(summary);
});

router.put('/category', async (req: AuthenticatedRequest, res) => {
  const parsed = categoryBudgetSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid category budget data' });
    return;
  }

  const db = getDb();
  const userId = req.auth!.userId;
  const cat = db
    .prepare(`SELECT id, type FROM categories WHERE id = ? AND user_id = ?`)
    .get(parsed.data.categoryId, userId) as { id: string; type: string } | undefined;

  if (!cat || cat.type !== 'expense') {
    res.status(400).json({ error: 'Category must be a valid expense category.' });
    return;
  }

  const now = new Date().toISOString();
  if (parsed.data.limitMinor === 0) {
    db.prepare(
      `DELETE FROM category_budgets WHERE user_id = ? AND year = ? AND month = ? AND category_id = ?`
    ).run(userId, parsed.data.year, parsed.data.month, parsed.data.categoryId);
  } else {
    db.prepare(
      `INSERT INTO category_budgets (id, user_id, year, month, category_id, limit_minor, currency, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id, year, month, category_id)
       DO UPDATE SET limit_minor = excluded.limit_minor,
                     currency = excluded.currency,
                     updated_at = excluded.updated_at`
    ).run(
      crypto.randomUUID(),
      userId,
      parsed.data.year,
      parsed.data.month,
      parsed.data.categoryId,
      parsed.data.limitMinor,
      parsed.data.currency,
      now,
      now
    );
  }

  const fxInfo = await getLatestFxRate(db);
  evaluateUserNotifications(db, userId, parsed.data.year, parsed.data.month, fxInfo);
  const summary = computeBudgetSummary(db, userId, parsed.data.year, parsed.data.month, fxInfo);
  res.json(summary);
});

router.post('/copy-previous', async (req: AuthenticatedRequest, res) => {
  const parsed = copyBudgetSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid month or year.' });
    return;
  }

  const db = getDb();
  const userId = req.auth!.userId;
  const prev = getPreviousMonth(parsed.data.year, parsed.data.month);
  const now = new Date().toISOString();

  const prevOverall = db
    .prepare(
      `SELECT overall_limit_minor, currency FROM monthly_budgets
       WHERE user_id = ? AND year = ? AND month = ?`
    )
    .get(userId, prev.year, prev.month) as
    | { overall_limit_minor: number; currency: 'INR' | 'USD' }
    | undefined;

  const prevCats = db
    .prepare(
      `SELECT category_id, limit_minor, currency FROM category_budgets
       WHERE user_id = ? AND year = ? AND month = ?`
    )
    .all(userId, prev.year, prev.month) as Array<{
    category_id: string;
    limit_minor: number;
    currency: 'INR' | 'USD';
  }>;

  if (!prevOverall && prevCats.length === 0) {
    res.status(404).json({ error: 'No budgets found in the previous month to copy.' });
    return;
  }

  withTransaction(db, () => {
    if (prevOverall) {
      db.prepare(
        `INSERT INTO monthly_budgets (id, user_id, year, month, overall_limit_minor, currency, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (user_id, year, month)
         DO UPDATE SET overall_limit_minor = excluded.overall_limit_minor,
                       currency = excluded.currency,
                       updated_at = excluded.updated_at`
      ).run(
        crypto.randomUUID(),
        userId,
        parsed.data.year,
        parsed.data.month,
        prevOverall.overall_limit_minor,
        prevOverall.currency,
        now,
        now
      );
    }

    for (const c of prevCats) {
      db.prepare(
        `INSERT INTO category_budgets (id, user_id, year, month, category_id, limit_minor, currency, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (user_id, year, month, category_id)
         DO UPDATE SET limit_minor = excluded.limit_minor,
                       currency = excluded.currency,
                       updated_at = excluded.updated_at`
      ).run(
        crypto.randomUUID(),
        userId,
        parsed.data.year,
        parsed.data.month,
        c.category_id,
        c.limit_minor,
        c.currency,
        now,
        now
      );
    }
  });

  const fxInfo = await getLatestFxRate(db);
  evaluateUserNotifications(db, userId, parsed.data.year, parsed.data.month, fxInfo);
  const summary = computeBudgetSummary(db, userId, parsed.data.year, parsed.data.month, fxInfo);
  res.json(summary);
});

export default router;

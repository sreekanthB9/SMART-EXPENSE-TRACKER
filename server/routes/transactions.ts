import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../auth.ts';
import { getDb } from '../db.ts';
import {
  computePeriodTotals,
  getMonthDateBounds,
  getUserDisplayPreferences,
  mapTransactionRow,
} from '../finance.ts';
import { getLatestFxRate } from '../fx.ts';
import { evaluateUserNotifications } from '../notifications.ts';
import type { CategoryRecord, CurrencyCode, TransactionType } from '../../shared/types.ts';

const router = Router();
router.use(requireAuth);

const categoryCreateSchema = z.object({
  type: z.enum(['income', 'expense']),
  name: z.string().trim().min(2, 'Category name is required').max(40),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).default('#64748b'),
  icon: z.string().trim().min(1).max(30).default('Tag'),
});

const txSchema = z.object({
  type: z.enum(['income', 'expense']),
  title: z.string().trim().min(1, 'Transaction name is required').max(120),
  categoryId: z.string().trim().min(1, 'Category is required'),
  amountMinor: z.number().int().positive('Amount must be greater than zero').max(100_000_000_000),
  currency: z.enum(['INR', 'USD']),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  paymentMethod: z.string().trim().min(1, 'Payment method is required').max(60),
  description: z.string().trim().max(500).default(''),
  idempotencyKey: z.string().trim().max(100).optional(),
});

router.get('/categories', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const typeParam = typeof req.query.type === 'string' ? req.query.type : undefined;
  const rows = (
    typeParam === 'income' || typeParam === 'expense'
      ? db
          .prepare(
            `SELECT id, type, name, icon, color, is_default
             FROM categories
             WHERE user_id = ? AND type = ?
             ORDER BY is_default DESC, name ASC`
          )
          .all(req.auth!.userId, typeParam)
      : db
          .prepare(
            `SELECT id, type, name, icon, color, is_default
             FROM categories
             WHERE user_id = ?
             ORDER BY type ASC, is_default DESC, name ASC`
          )
          .all(req.auth!.userId)
  ) as Array<{
    id: string;
    type: 'income' | 'expense';
    name: string;
    icon: string;
    color: string;
    is_default: number;
  }>;

  const categories: CategoryRecord[] = rows.map((r) => ({
    id: r.id,
    type: r.type,
    name: r.name,
    icon: r.icon,
    color: r.color,
    isDefault: Boolean(r.is_default),
  }));

  res.json({ categories });
});

router.post('/categories', (req: AuthenticatedRequest, res) => {
  const parsed = categoryCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid category data' });
    return;
  }

  const db = getDb();
  const existing = db
    .prepare('SELECT id FROM categories WHERE user_id = ? AND type = ? AND LOWER(name) = LOWER(?)')
    .get(req.auth!.userId, parsed.data.type, parsed.data.name);

  if (existing) {
    res.status(409).json({ error: 'A category with this name already exists.' });
    return;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO categories (id, user_id, type, name, icon, color, is_default, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(id, req.auth!.userId, parsed.data.type, parsed.data.name, parsed.data.icon, parsed.data.color, now);

  res.status(201).json({
    category: {
      id,
      type: parsed.data.type,
      name: parsed.data.name,
      icon: parsed.data.icon,
      color: parsed.data.color,
      isDefault: false,
    },
  });
});

router.get('/period-summary', async (req: AuthenticatedRequest, res) => {
  const type = req.query.type === 'income' ? 'income' : 'expense';
  const now = new Date();
  const year = Number(req.query.year) || now.getFullYear();
  const month = Number(req.query.month) || now.getMonth() + 1;
  const referenceDate =
    typeof req.query.referenceDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.referenceDate)
      ? req.query.referenceDate
      : now.toISOString().slice(0, 10);

  const db = getDb();
  const fxInfo = await getLatestFxRate(db);
  const summary = computePeriodTotals(db, req.auth!.userId, type, year, month, referenceDate, fxInfo);
  res.json(summary);
});

router.get('/', async (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const userId = req.auth!.userId;
  const { preferredCurrency } = getUserDisplayPreferences(db, userId);
  const fxInfo = await getLatestFxRate(db);

  const conditions: string[] = ['t.user_id = ?'];
  const params: Array<string | number> = [userId];

  const type = typeof req.query.type === 'string' ? req.query.type : 'all';
  if (type === 'income' || type === 'expense' || type === 'transfer') {
    conditions.push('t.type = ?');
    params.push(type);
  }

  const categoryId = typeof req.query.categoryId === 'string' ? req.query.categoryId.trim() : '';
  if (categoryId && categoryId !== 'all') {
    conditions.push('t.category_id = ?');
    params.push(categoryId);
  }

  const paymentMethod =
    typeof req.query.paymentMethod === 'string' ? req.query.paymentMethod.trim() : '';
  if (paymentMethod && paymentMethod !== 'all') {
    conditions.push('t.payment_method = ?');
    params.push(paymentMethod);
  }

  const startDate = typeof req.query.startDate === 'string' ? req.query.startDate.trim() : '';
  const endDate = typeof req.query.endDate === 'string' ? req.query.endDate.trim() : '';
  const yearParam = Number(req.query.year);
  const monthParam = Number(req.query.month);

  if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    conditions.push('t.transaction_date >= ?');
    params.push(startDate);
  }
  if (endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    conditions.push('t.transaction_date <= ?');
    params.push(endDate);
  }
  if (!startDate && !endDate && yearParam >= 2000 && monthParam >= 1 && monthParam <= 12) {
    const bounds = getMonthDateBounds(yearParam, monthParam);
    conditions.push('t.transaction_date >= ? AND t.transaction_date <= ?');
    params.push(bounds.start, bounds.end);
  } else if (!startDate && !endDate && yearParam >= 2000) {
    conditions.push('t.transaction_date >= ? AND t.transaction_date <= ?');
    params.push(`${yearParam}-01-01`, `${yearParam}-12-31`);
  }

  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  if (search) {
    conditions.push('(LOWER(t.title) LIKE ? OR LOWER(t.description) LIKE ? OR LOWER(t.category_name) LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like);
  }

  const sql = `
    SELECT t.*, c.color AS category_color
    FROM transactions t
    LEFT JOIN categories c ON c.id = t.category_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY t.transaction_date DESC, t.created_at DESC
  `;

  const rawRows = db.prepare(sql).all(...params) as Array<{
    id: string;
    user_id: string;
    type: TransactionType;
    title: string;
    category_id: string | null;
    category_name: string;
    category_color?: string | null;
    amount_minor: number;
    currency: CurrencyCode;
    transaction_date: string;
    payment_method: string;
    description: string;
    created_at: string;
    updated_at: string;
  }>;

  let mapped = rawRows.map((row) => mapTransactionRow(row, preferredCurrency, fxInfo));

  const sort = typeof req.query.sort === 'string' ? req.query.sort : 'newest';
  if (sort === 'oldest') {
    mapped = mapped.sort((a, b) =>
      a.transactionDate === b.transactionDate
        ? a.createdAt.localeCompare(b.createdAt)
        : a.transactionDate.localeCompare(b.transactionDate)
    );
  } else if (sort === 'amount_desc') {
    mapped = mapped.sort((a, b) => b.convertedAmountMinor - a.convertedAmountMinor);
  } else if (sort === 'amount_asc') {
    mapped = mapped.sort((a, b) => a.convertedAmountMinor - b.convertedAmountMinor);
  }

  const total = mapped.length;
  const returnAll = req.query.all === 'true';
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 15));
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);

  const items = returnAll
    ? mapped
    : mapped.slice((safePage - 1) * pageSize, safePage * pageSize);

  const totalAmountMinor = mapped.reduce((acc, item) => acc + item.convertedAmountMinor, 0);

  res.json({
    items,
    total,
    page: safePage,
    pageSize,
    totalPages,
    totalAmountMinor,
    displayCurrency: preferredCurrency,
    fxInfo,
  });
});

router.post('/', async (req: AuthenticatedRequest, res) => {
  const parsed = txSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid transaction input' });
    return;
  }

  const db = getDb();
  const userId = req.auth!.userId;
  const fxInfo = await getLatestFxRate(db);
  const { preferredCurrency } = getUserDisplayPreferences(db, userId);

  // Prevent duplicate submissions if idempotencyKey matches an existing row
  if (parsed.data.idempotencyKey) {
    const existing = db
      .prepare(
        `SELECT t.*, c.color AS category_color
         FROM transactions t
         LEFT JOIN categories c ON c.id = t.category_id
         WHERE t.user_id = ? AND t.idempotency_key = ?`
      )
      .get(userId, parsed.data.idempotencyKey) as any;

    if (existing) {
      res.status(200).json({
        transaction: mapTransactionRow(existing, preferredCurrency, fxInfo),
        deduplicated: true,
      });
      return;
    }
  }

  const category = db
    .prepare('SELECT id, type, name, color FROM categories WHERE id = ? AND user_id = ?')
    .get(parsed.data.categoryId, userId) as
    | { id: string; type: 'income' | 'expense'; name: string; color: string }
    | undefined;

  if (!category || category.type !== parsed.data.type) {
    res.status(400).json({ error: 'Selected category does not match transaction type.' });
    return;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO transactions
     (id, user_id, type, title, category_id, category_name, amount_minor, currency,
      transaction_date, payment_method, description, idempotency_key, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    parsed.data.type,
    parsed.data.title,
    category.id,
    category.name,
    parsed.data.amountMinor,
    parsed.data.currency,
    parsed.data.transactionDate,
    parsed.data.paymentMethod,
    parsed.data.description,
    parsed.data.idempotencyKey ?? null,
    now,
    now
  );

  const txYear = Number(parsed.data.transactionDate.slice(0, 4));
  const txMonth = Number(parsed.data.transactionDate.slice(5, 7));
  evaluateUserNotifications(db, userId, txYear, txMonth, fxInfo);

  const created = db
    .prepare(
      `SELECT t.*, c.color AS category_color
       FROM transactions t
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.id = ?`
    )
    .get(id) as any;

  res.status(201).json({
    transaction: mapTransactionRow(created, preferredCurrency, fxInfo),
  });
});

router.put('/:id', async (req: AuthenticatedRequest, res) => {
  const parsed = txSchema.omit({ idempotencyKey: true }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid transaction data' });
    return;
  }

  const db = getDb();
  const userId = req.auth!.userId;
  const txId = String(req.params.id);

  const existing = db
    .prepare('SELECT id, transaction_date FROM transactions WHERE id = ? AND user_id = ?')
    .get(txId, userId) as { id: string; transaction_date: string } | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Transaction not found.' });
    return;
  }

  const category = db
    .prepare('SELECT id, type, name, color FROM categories WHERE id = ? AND user_id = ?')
    .get(parsed.data.categoryId, userId) as
    | { id: string; type: 'income' | 'expense'; name: string; color: string }
    | undefined;

  if (!category || category.type !== parsed.data.type) {
    res.status(400).json({ error: 'Selected category does not match transaction type.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE transactions
     SET type = ?, title = ?, category_id = ?, category_name = ?, amount_minor = ?, currency = ?,
         transaction_date = ?, payment_method = ?, description = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    parsed.data.type,
    parsed.data.title,
    category.id,
    category.name,
    parsed.data.amountMinor,
    parsed.data.currency,
    parsed.data.transactionDate,
    parsed.data.paymentMethod,
    parsed.data.description,
    now,
    txId,
    userId
  );

  const fxInfo = await getLatestFxRate(db);
  const { preferredCurrency } = getUserDisplayPreferences(db, userId);

  const txYear = Number(parsed.data.transactionDate.slice(0, 4));
  const txMonth = Number(parsed.data.transactionDate.slice(5, 7));
  evaluateUserNotifications(db, userId, txYear, txMonth, fxInfo);

  const updated = db
    .prepare(
      `SELECT t.*, c.color AS category_color
       FROM transactions t
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.id = ?`
    )
    .get(txId) as any;

  res.json({
    transaction: mapTransactionRow(updated, preferredCurrency, fxInfo),
  });
});

router.delete('/:id', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const result = db
    .prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?')
    .run(String(req.params.id), req.auth!.userId);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Transaction not found.' });
    return;
  }

  res.json({ ok: true });
});

export default router;

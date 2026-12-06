import { Router } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../auth.ts';
import { getDb } from '../db.ts';
import {
  computeAnalytics,
  computeBudgetSummary,
  computeDashboardSummary,
  computeMonthlyProgress,
  computeSavingsGoals,
  computeSmartInsights,
  getMonthDateBounds,
  getUserDisplayPreferences,
  mapTransactionRow,
} from '../finance.ts';
import { getLatestFxRate } from '../fx.ts';
import { evaluateUserNotifications } from '../notifications.ts';

const router = Router();
router.use(requireAuth);

router.get('/dashboard', async (req: AuthenticatedRequest, res) => {
  const now = new Date();
  const year = Number(req.query.year) || now.getFullYear();
  const month = Number(req.query.month) || now.getMonth() + 1;
  const db = getDb();
  const fxInfo = await getLatestFxRate(db);
  evaluateUserNotifications(db, req.auth!.userId, year, month, fxInfo);
  const summary = computeDashboardSummary(db, req.auth!.userId, year, month, fxInfo);
  const insights = computeSmartInsights(db, req.auth!.userId, year, month, fxInfo);
  res.json({ ...summary, insights });
});

router.get('/overview', async (req: AuthenticatedRequest, res) => {
  const now = new Date();
  const year = Number(req.query.year) || now.getFullYear();
  const month = Number(req.query.month) || now.getMonth() + 1;
  const db = getDb();
  const fxInfo = await getLatestFxRate(db);
  const analytics = computeAnalytics(db, req.auth!.userId, year, month, fxInfo);
  const insights = computeSmartInsights(db, req.auth!.userId, year, month, fxInfo);
  res.json({ ...analytics, insights });
});

router.get('/monthly-progress', async (req: AuthenticatedRequest, res) => {
  const now = new Date();
  const year = Number(req.query.year) || now.getFullYear();
  const db = getDb();
  const fxInfo = await getLatestFxRate(db);
  const progress = computeMonthlyProgress(db, req.auth!.userId, year, fxInfo);
  res.json(progress);
});

router.get('/insights', async (req: AuthenticatedRequest, res) => {
  const now = new Date();
  const year = Number(req.query.year) || now.getFullYear();
  const month = Number(req.query.month) || now.getMonth() + 1;
  const db = getDb();
  const fxInfo = await getLatestFxRate(db);
  const insights = computeSmartInsights(db, req.auth!.userId, year, month, fxInfo);
  res.json({ insights });
});

router.get('/report-data', async (req: AuthenticatedRequest, res) => {
  const now = new Date();
  const reportType = typeof req.query.reportType === 'string' ? req.query.reportType : 'monthly';
  const year = Number(req.query.year) || now.getFullYear();
  const month = Number(req.query.month) || now.getMonth() + 1;

  const db = getDb();
  const userId = req.auth!.userId;
  const fxInfo = await getLatestFxRate(db);
  const { preferredCurrency } = getUserDisplayPreferences(db, userId);

  const user = db
    .prepare('SELECT name, email FROM users WHERE id = ?')
    .get(userId) as { name: string; email: string };

  const dashboard = computeDashboardSummary(db, userId, year, month, fxInfo);
  const monthlyProgress = computeMonthlyProgress(db, userId, year, fxInfo);
  const budgetSummary = computeBudgetSummary(db, userId, year, month, fxInfo);
  const goals = computeSavingsGoals(db, userId, fxInfo);
  const insights = computeSmartInsights(db, userId, year, month, fxInfo);

  const isYearlyScope =
    reportType === 'yearly' || reportType === 'complete';
  const rangeStart = isYearlyScope ? `${year}-01-01` : getMonthDateBounds(year, month).start;
  const rangeEnd = isYearlyScope ? `${year}-12-31` : getMonthDateBounds(year, month).end;

  let txSql = `
    SELECT t.*, c.color AS category_color
    FROM transactions t
    LEFT JOIN categories c ON c.id = t.category_id
    WHERE t.user_id = ? AND t.transaction_date >= ? AND t.transaction_date <= ?
  `;
  const txParams: Array<string | number> = [userId, rangeStart, rangeEnd];

  if (reportType === 'income') {
    txSql += ` AND t.type = 'income'`;
  } else if (reportType === 'expense' || reportType === 'category') {
    txSql += ` AND t.type = 'expense'`;
  }
  txSql += ` ORDER BY t.transaction_date DESC, t.created_at DESC`;

  const rawTxs = db.prepare(txSql).all(...txParams) as any[];
  const transactions = rawTxs.map((r) => mapTransactionRow(r, preferredCurrency, fxInfo));

  // Yearly totals + category breakdown for yearly / complete reports
  let yearlyIncomeMinor = 0;
  let yearlyExpensesMinor = 0;
  for (const row of monthlyProgress.rows) {
    yearlyIncomeMinor += row.incomeMinor;
    yearlyExpensesMinor += row.expensesMinor;
  }
  const yearlySavingsMinor = yearlyIncomeMinor - yearlyExpensesMinor;
  const yearlySavingsPct =
    yearlyIncomeMinor > 0 ? Number(((yearlySavingsMinor / yearlyIncomeMinor) * 100).toFixed(1)) : 0;

  // Build category breakdown over the report's scope (month or full year)
  const catMap = new Map<
    string,
    { categoryName: string; color: string; amountMinor: number; transactionCount: number }
  >();
  let scopedExpenseTotal = 0;
  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    scopedExpenseTotal += tx.convertedAmountMinor;
    const existing = catMap.get(tx.categoryName);
    if (existing) {
      existing.amountMinor += tx.convertedAmountMinor;
      existing.transactionCount += 1;
    } else {
      catMap.set(tx.categoryName, {
        categoryName: tx.categoryName,
        color: tx.categoryColor ?? '#64748b',
        amountMinor: tx.convertedAmountMinor,
        transactionCount: 1,
      });
    }
  }

  const scopedCategoryBreakdown = Array.from(catMap.values())
    .map((c) => ({
      ...c,
      percentage:
        scopedExpenseTotal > 0 ? Number(((c.amountMinor / scopedExpenseTotal) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.amountMinor - a.amountMinor);

  res.json({
    reportType,
    year,
    month,
    generatedAt: new Date().toISOString(),
    user,
    displayCurrency: preferredCurrency,
    fxInfo,
    dashboard,
    yearlySummary: {
      totalIncomeMinor: yearlyIncomeMinor,
      totalExpensesMinor: yearlyExpensesMinor,
      totalSavingsMinor: yearlySavingsMinor,
      savingsPercentage: yearlySavingsPct,
    },
    monthlyProgress: monthlyProgress.rows,
    budgetSummary,
    goals,
    insights,
    scopedCategoryBreakdown,
    transactions,
  });
});

export default router;

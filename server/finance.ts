import type { DatabaseSync } from 'node:sqlite';
import { convertMinor } from './fx.ts';
import type {
  AnalyticsResponse,
  BudgetSummaryResponse,
  CategoryBreakdownItem,
  CurrencyCode,
  DashboardSummary,
  FxRateInfo,
  MonthlyProgressRow,
  PeriodSummaryTotals,
  SavingsContributionRecord,
  SavingsGoalRecord,
  SmartInsight,
  TransactionRecord,
  TransactionType,
} from '../shared/types.ts';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatMinorSimple(amountMinor: number, currency: CurrencyCode): string {
  const major = amountMinor / 100;
  return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(major);
}

export function getMonthDateBounds(year: number, month: number): { start: string; end: string; daysInMonth: number } {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, '0');
  return {
    start: `${year}-${mm}-01`,
    end: `${year}-${mm}-${String(daysInMonth).padStart(2, '0')}`,
    daysInMonth,
  };
}

export function getPreviousMonth(year: number, month: number): { year: number; month: number } {
  if (month === 1) return { year: year - 1, month: 12 };
  return { year, month: month - 1 };
}

interface RawTxRow {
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
}

export function mapTransactionRow(
  row: RawTxRow,
  displayCurrency: CurrencyCode,
  fxInfo: FxRateInfo
): TransactionRecord {
  const conv = convertMinor(row.amount_minor, row.currency, displayCurrency, fxInfo);
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    categoryId: row.category_id,
    categoryName: row.category_name,
    categoryColor: row.category_color ?? '#64748b',
    amountMinor: row.amount_minor,
    currency: row.currency,
    convertedAmountMinor: conv.convertedMinor,
    displayCurrency,
    isConverted: conv.isConverted,
    fxRateUsed: conv.rateUsed,
    transactionDate: row.transaction_date,
    paymentMethod: row.payment_method,
    description: row.description,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getUserDisplayPreferences(db: DatabaseSync, userId: string): {
  preferredCurrency: CurrencyCode;
  openingBalanceMinor: number;
  openingBalanceCurrency: CurrencyCode;
} {
  const row = db
    .prepare(
      `SELECT u.opening_balance_minor, u.opening_balance_currency, p.preferred_currency
       FROM users u
       LEFT JOIN user_preferences p ON p.user_id = u.id
       WHERE u.id = ?`
    )
    .get(userId) as
    | {
        opening_balance_minor: number;
        opening_balance_currency: CurrencyCode;
        preferred_currency: CurrencyCode | null;
      }
    | undefined;

  return {
    preferredCurrency: row?.preferred_currency ?? 'INR',
    openingBalanceMinor: row?.opening_balance_minor ?? 0,
    openingBalanceCurrency: row?.opening_balance_currency ?? 'INR',
  };
}

function getTransactionsInRange(
  db: DatabaseSync,
  userId: string,
  startDate: string,
  endDate: string,
  displayCurrency: CurrencyCode,
  fxInfo: FxRateInfo
): TransactionRecord[] {
  const rows = db
    .prepare(
      `SELECT t.*, c.color AS category_color
       FROM transactions t
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.user_id = ? AND t.transaction_date >= ? AND t.transaction_date <= ?
       ORDER BY t.transaction_date DESC, t.created_at DESC`
    )
    .all(userId, startDate, endDate) as unknown as RawTxRow[];

  return rows.map((row) => mapTransactionRow(row, displayCurrency, fxInfo));
}

function getCumulativeLedgerTotalsUpTo(
  db: DatabaseSync,
  userId: string,
  endDate: string,
  displayCurrency: CurrencyCode,
  fxInfo: FxRateInfo
): { incomeMinor: number; expensesMinor: number; hasConverted: boolean } {
  const rows = db
    .prepare(
      `SELECT type, amount_minor, currency
       FROM transactions
       WHERE user_id = ? AND transaction_date <= ? AND type IN ('income', 'expense')`
    )
    .all(userId, endDate) as Array<{ type: 'income' | 'expense'; amount_minor: number; currency: CurrencyCode }>;

  let incomeMinor = 0;
  let expensesMinor = 0;
  let hasConverted = false;

  for (const row of rows) {
    const conv = convertMinor(row.amount_minor, row.currency, displayCurrency, fxInfo);
    if (conv.isConverted) hasConverted = true;
    if (row.type === 'income') incomeMinor += conv.convertedMinor;
    else expensesMinor += conv.convertedMinor;
  }

  return { incomeMinor, expensesMinor, hasConverted };
}

function getOverallMonthlyBudget(
  db: DatabaseSync,
  userId: string,
  year: number,
  month: number,
  displayCurrency: CurrencyCode,
  fxInfo: FxRateInfo
): {
  id: string | null;
  limitMinor: number | null;
  currency: CurrencyCode;
  convertedLimitMinor: number | null;
  isConverted: boolean;
} {
  const row = db
    .prepare(
      `SELECT id, overall_limit_minor, currency
       FROM monthly_budgets
       WHERE user_id = ? AND year = ? AND month = ?`
    )
    .get(userId, year, month) as { id: string; overall_limit_minor: number; currency: CurrencyCode } | undefined;

  if (!row) {
    return {
      id: null,
      limitMinor: null,
      currency: displayCurrency,
      convertedLimitMinor: null,
      isConverted: false,
    };
  }

  const conv = convertMinor(row.overall_limit_minor, row.currency, displayCurrency, fxInfo);
  return {
    id: row.id,
    limitMinor: row.overall_limit_minor,
    currency: row.currency,
    convertedLimitMinor: conv.convertedMinor,
    isConverted: conv.isConverted,
  };
}

function computeCategoryBreakdown(
  db: DatabaseSync,
  userId: string,
  year: number,
  month: number,
  expenses: TransactionRecord[],
  totalExpensesMinor: number,
  displayCurrency: CurrencyCode,
  fxInfo: FxRateInfo
): CategoryBreakdownItem[] {
  const catBudgets = db
    .prepare(
      `SELECT category_id, limit_minor, currency
       FROM category_budgets
       WHERE user_id = ? AND year = ? AND month = ?`
    )
    .all(userId, year, month) as Array<{ category_id: string; limit_minor: number; currency: CurrencyCode }>;

  const budgetByCatId = new Map<string, number>();
  for (const b of catBudgets) {
    budgetByCatId.set(
      b.category_id,
      convertMinor(b.limit_minor, b.currency, displayCurrency, fxInfo).convertedMinor
    );
  }

  const map = new Map<
    string,
    { categoryId: string | null; categoryName: string; color: string; amountMinor: number; count: number }
  >();

  for (const tx of expenses) {
    if (tx.type !== 'expense') continue;
    const key = tx.categoryId ?? `name:${tx.categoryName}`;
    const existing = map.get(key);
    if (existing) {
      existing.amountMinor += tx.convertedAmountMinor;
      existing.count += 1;
    } else {
      map.set(key, {
        categoryId: tx.categoryId,
        categoryName: tx.categoryName,
        color: tx.categoryColor ?? '#64748b',
        amountMinor: tx.convertedAmountMinor,
        count: 1,
      });
    }
  }

  const list: CategoryBreakdownItem[] = [];
  for (const item of map.values()) {
    const budgetLimitMinor = item.categoryId ? (budgetByCatId.get(item.categoryId) ?? null) : null;
    const budgetUsagePct =
      budgetLimitMinor && budgetLimitMinor > 0
        ? Number(((item.amountMinor / budgetLimitMinor) * 100).toFixed(1))
        : null;
    list.push({
      categoryId: item.categoryId,
      categoryName: item.categoryName,
      color: item.color,
      amountMinor: item.amountMinor,
      transactionCount: item.count,
      percentage:
        totalExpensesMinor > 0
          ? Number(((item.amountMinor / totalExpensesMinor) * 100).toFixed(1))
          : 0,
      budgetLimitMinor,
      budgetUsagePct,
      isOverBudget: budgetLimitMinor !== null ? item.amountMinor > budgetLimitMinor : false,
    });
  }

  return list.sort((a, b) => b.amountMinor - a.amountMinor);
}

export function computeDashboardSummary(
  db: DatabaseSync,
  userId: string,
  year: number,
  month: number,
  fxInfo: FxRateInfo
): DashboardSummary {
  const prefs = getUserDisplayPreferences(db, userId);
  const displayCurrency = prefs.preferredCurrency;
  const { start, end, daysInMonth } = getMonthDateBounds(year, month);
  const monthTxs = getTransactionsInRange(db, userId, start, end, displayCurrency, fxInfo);

  let totalIncomeMinor = 0;
  let totalExpensesMinor = 0;
  let hasConvertedItems = false;

  const dailyMap = new Map<string, { expensesMinor: number; incomeMinor: number }>();
  for (let d = 1; d <= daysInMonth; d++) {
    const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    dailyMap.set(dateKey, { expensesMinor: 0, incomeMinor: 0 });
  }

  for (const tx of monthTxs) {
    if (tx.type === 'transfer') continue;
    if (tx.isConverted) hasConvertedItems = true;
    const dayBucket = dailyMap.get(tx.transactionDate);
    if (tx.type === 'income') {
      totalIncomeMinor += tx.convertedAmountMinor;
      if (dayBucket) dayBucket.incomeMinor += tx.convertedAmountMinor;
    } else if (tx.type === 'expense') {
      totalExpensesMinor += tx.convertedAmountMinor;
      if (dayBucket) dayBucket.expensesMinor += tx.convertedAmountMinor;
    }
  }

  const totalSavingsMinor = totalIncomeMinor - totalExpensesMinor;
  const savingsPercentage =
    totalIncomeMinor > 0 ? Number(((totalSavingsMinor / totalIncomeMinor) * 100).toFixed(1)) : 0;

  const openingConv = convertMinor(
    prefs.openingBalanceMinor,
    prefs.openingBalanceCurrency,
    displayCurrency,
    fxInfo
  );
  if (openingConv.isConverted && prefs.openingBalanceMinor !== 0) {
    hasConvertedItems = true;
  }

  const cumulative = getCumulativeLedgerTotalsUpTo(db, userId, end, displayCurrency, fxInfo);
  if (cumulative.hasConverted) hasConvertedItems = true;

  const availableBalanceMinor =
    openingConv.convertedMinor + cumulative.incomeMinor - cumulative.expensesMinor;

  const budget = getOverallMonthlyBudget(db, userId, year, month, displayCurrency, fxInfo);
  if (budget.isConverted) hasConvertedItems = true;
  const monthlyBudgetMinor = budget.convertedLimitMinor;
  const remainingBudgetMinor =
    monthlyBudgetMinor !== null ? monthlyBudgetMinor - totalExpensesMinor : null;
  const budgetUsagePercentage =
    monthlyBudgetMinor && monthlyBudgetMinor > 0
      ? Number(((totalExpensesMinor / monthlyBudgetMinor) * 100).toFixed(1))
      : 0;

  const dailySpendingSeries = Array.from(dailyMap.entries()).map(([date, vals]) => ({
    day: String(Number(date.slice(8, 10))),
    date,
    expensesMinor: vals.expensesMinor,
    incomeMinor: vals.incomeMinor,
  }));

  const categoryBreakdown = computeCategoryBreakdown(
    db,
    userId,
    year,
    month,
    monthTxs,
    totalExpensesMinor,
    displayCurrency,
    fxInfo
  );

  const goals = db
    .prepare('SELECT target_amount_minor, saved_amount_minor, currency, status FROM savings_goals WHERE user_id = ?')
    .all(userId) as Array<{
    target_amount_minor: number;
    saved_amount_minor: number;
    currency: CurrencyCode;
    status: 'active' | 'completed';
  }>;

  let activeCount = 0;
  let completedCount = 0;
  let totalTargetMinor = 0;
  let totalSavedMinor = 0;

  for (const g of goals) {
    if (g.status === 'completed') completedCount += 1;
    else activeCount += 1;
    const tConv = convertMinor(g.target_amount_minor, g.currency, displayCurrency, fxInfo);
    const sConv = convertMinor(g.saved_amount_minor, g.currency, displayCurrency, fxInfo);
    totalTargetMinor += tConv.convertedMinor;
    totalSavedMinor += sConv.convertedMinor;
  }

  const overallProgressPct =
    totalTargetMinor > 0
      ? Math.min(100, Number(((totalSavedMinor / totalTargetMinor) * 100).toFixed(1)))
      : 0;

  return {
    year,
    month,
    displayCurrency,
    fxInfo,
    hasConvertedItems,
    totalIncomeMinor,
    totalExpensesMinor,
    totalSavingsMinor,
    savingsPercentage,
    availableBalanceMinor,
    openingBalanceConvertedMinor: openingConv.convertedMinor,
    monthlyBudgetMinor,
    remainingBudgetMinor,
    budgetUsagePercentage,
    dailySpendingSeries,
    categoryBreakdown,
    recentTransactions: monthTxs.slice(0, 6),
    activeGoalsSummary: {
      activeCount,
      completedCount,
      totalTargetMinor,
      totalSavedMinor,
      overallProgressPct,
    },
  };
}

export function computePeriodTotals(
  db: DatabaseSync,
  userId: string,
  type: 'income' | 'expense',
  year: number,
  month: number,
  referenceDate: string,
  fxInfo: FxRateInfo
): PeriodSummaryTotals {
  const { preferredCurrency } = getUserDisplayPreferences(db, userId);

  const refDt = new Date(`${referenceDate}T00:00:00Z`);
  const weekStartDt = new Date(refDt.getTime() - 6 * 24 * 60 * 60 * 1000);
  const weekStart = weekStartDt.toISOString().slice(0, 10);

  const { start: monthStart, end: monthEnd } = getMonthDateBounds(year, month);
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;

  const earliest = weekStart < yearStart ? weekStart : yearStart;
  const latest = referenceDate > yearEnd ? referenceDate : yearEnd;

  const rows = db
    .prepare(
      `SELECT amount_minor, currency, transaction_date
       FROM transactions
       WHERE user_id = ? AND type = ? AND transaction_date >= ? AND transaction_date <= ?`
    )
    .all(userId, type, earliest, latest) as Array<{
    amount_minor: number;
    currency: CurrencyCode;
    transaction_date: string;
  }>;

  let dailyMinor = 0;
  let weeklyMinor = 0;
  let monthlyMinor = 0;
  let yearlyMinor = 0;

  for (const r of rows) {
    const amt = convertMinor(r.amount_minor, r.currency, preferredCurrency, fxInfo).convertedMinor;
    if (r.transaction_date === referenceDate) dailyMinor += amt;
    if (r.transaction_date >= weekStart && r.transaction_date <= referenceDate) weeklyMinor += amt;
    if (r.transaction_date >= monthStart && r.transaction_date <= monthEnd) monthlyMinor += amt;
    if (r.transaction_date >= yearStart && r.transaction_date <= yearEnd) yearlyMinor += amt;
  }

  return {
    dailyMinor,
    weeklyMinor,
    monthlyMinor,
    yearlyMinor,
    displayCurrency: preferredCurrency,
  };
}

export function computeMonthlyProgress(
  db: DatabaseSync,
  userId: string,
  year: number,
  fxInfo: FxRateInfo
): { year: number; displayCurrency: CurrencyCode; rows: MonthlyProgressRow[] } {
  const { preferredCurrency } = getUserDisplayPreferences(db, userId);

  const prevDecStart = `${year - 1}-12-01`;
  const yearEnd = `${year}-12-31`;

  const txRows = db
    .prepare(
      `SELECT type, amount_minor, currency, transaction_date
       FROM transactions
       WHERE user_id = ? AND type IN ('income', 'expense')
         AND transaction_date >= ? AND transaction_date <= ?`
    )
    .all(userId, prevDecStart, yearEnd) as Array<{
    type: 'income' | 'expense';
    amount_minor: number;
    currency: CurrencyCode;
    transaction_date: string;
  }>;

  const budgetRows = db
    .prepare(
      `SELECT month, overall_limit_minor, currency
       FROM monthly_budgets
       WHERE user_id = ? AND year = ?`
    )
    .all(userId, year) as Array<{ month: number; overall_limit_minor: number; currency: CurrencyCode }>;

  const budgetByMonth = new Map<number, number>();
  for (const b of budgetRows) {
    budgetByMonth.set(
      b.month,
      convertMinor(b.overall_limit_minor, b.currency, preferredCurrency, fxInfo).convertedMinor
    );
  }

  const buckets = new Map<string, { income: number; expenses: number; count: number }>();
  buckets.set(`${year - 1}-12`, { income: 0, expenses: 0, count: 0 });
  for (let m = 1; m <= 12; m++) {
    buckets.set(`${year}-${String(m).padStart(2, '0')}`, { income: 0, expenses: 0, count: 0 });
  }

  for (const r of txRows) {
    const ym = r.transaction_date.slice(0, 7);
    const bucket = buckets.get(ym);
    if (!bucket) continue;
    const amt = convertMinor(r.amount_minor, r.currency, preferredCurrency, fxInfo).convertedMinor;
    if (r.type === 'income') bucket.income += amt;
    else bucket.expenses += amt;
    bucket.count += 1;
  }

  const rows: MonthlyProgressRow[] = [];
  for (let m = 1; m <= 12; m++) {
    const curr = buckets.get(`${year}-${String(m).padStart(2, '0')}`)!;
    const prevKey = m === 1 ? `${year - 1}-12` : `${year}-${String(m - 1).padStart(2, '0')}`;
    const prev = buckets.get(prevKey)!;

    const savingsMinor = curr.income - curr.expenses;
    const prevSavings = prev.income - prev.expenses;
    const savingsPct = curr.income > 0 ? Number(((savingsMinor / curr.income) * 100).toFixed(1)) : 0;

    const hasPrevData = prev.count > 0;
    const expenseChangeMinor = hasPrevData ? curr.expenses - prev.expenses : null;
    const expenseChangePct =
      hasPrevData && prev.expenses > 0
        ? Number((((curr.expenses - prev.expenses) / prev.expenses) * 100).toFixed(1))
        : null;
    const savingsChangeMinor = hasPrevData ? savingsMinor - prevSavings : null;

    const budgetLimitMinor = budgetByMonth.get(m) ?? null;
    const budgetUsagePct =
      budgetLimitMinor && budgetLimitMinor > 0
        ? Number(((curr.expenses / budgetLimitMinor) * 100).toFixed(1))
        : null;

    let budgetStatus: MonthlyProgressRow['budgetStatus'] = 'No Budget';
    if (budgetLimitMinor !== null && budgetLimitMinor > 0) {
      if (curr.expenses > budgetLimitMinor) budgetStatus = 'Over Budget';
      else if ((budgetUsagePct ?? 0) >= 75) budgetStatus = 'Near Limit';
      else budgetStatus = 'Within Budget';
    }

    rows.push({
      year,
      month: m,
      monthLabel: MONTH_NAMES[m - 1],
      incomeMinor: curr.income,
      expensesMinor: curr.expenses,
      savingsMinor,
      savingsPct,
      expenseChangeMinor,
      expenseChangePct,
      savingsChangeMinor,
      budgetLimitMinor,
      budgetUsagePct,
      budgetStatus,
      transactionCount: curr.count,
    });
  }

  return { year, displayCurrency: preferredCurrency, rows };
}

export function computeBudgetSummary(
  db: DatabaseSync,
  userId: string,
  year: number,
  month: number,
  fxInfo: FxRateInfo
): BudgetSummaryResponse {
  const { preferredCurrency } = getUserDisplayPreferences(db, userId);
  const { start, end } = getMonthDateBounds(year, month);
  const monthTxs = getTransactionsInRange(db, userId, start, end, preferredCurrency, fxInfo);

  const expensesByCatId = new Map<string, number>();
  let totalSpentMinor = 0;

  for (const tx of monthTxs) {
    if (tx.type !== 'expense') continue;
    totalSpentMinor += tx.convertedAmountMinor;
    if (tx.categoryId) {
      expensesByCatId.set(
        tx.categoryId,
        (expensesByCatId.get(tx.categoryId) ?? 0) + tx.convertedAmountMinor
      );
    }
  }

  const overall = getOverallMonthlyBudget(db, userId, year, month, preferredCurrency, fxInfo);
  const overallLimit = overall.convertedLimitMinor;
  const overallRemaining = overallLimit !== null ? overallLimit - totalSpentMinor : null;
  const overallUsage =
    overallLimit && overallLimit > 0
      ? Number(((totalSpentMinor / overallLimit) * 100).toFixed(1))
      : 0;

  const resolveStatus = (
    limit: number | null,
    spent: number,
    usage: number
  ): 'within' | 'warning_75' | 'warning_90' | 'exceeded' | 'unset' => {
    if (limit === null || limit <= 0) return 'unset';
    if (spent > limit || usage >= 100) return 'exceeded';
    if (usage >= 90) return 'warning_90';
    if (usage >= 75) return 'warning_75';
    return 'within';
  };

  const expenseCats = db
    .prepare(
      `SELECT id, name, color
       FROM categories
       WHERE user_id = ? AND type = 'expense'
       ORDER BY is_default DESC, name ASC`
    )
    .all(userId) as Array<{ id: string; name: string; color: string }>;

  const catBudgetRows = db
    .prepare(
      `SELECT category_id, limit_minor, currency
       FROM category_budgets
       WHERE user_id = ? AND year = ? AND month = ?`
    )
    .all(userId, year, month) as Array<{ category_id: string; limit_minor: number; currency: CurrencyCode }>;

  const catBudgetMap = new Map<string, { limitMinor: number; currency: CurrencyCode }>();
  for (const b of catBudgetRows) {
    catBudgetMap.set(b.category_id, { limitMinor: b.limit_minor, currency: b.currency });
  }

  let totalCategoryLimitsMinor = 0;
  const categoryBudgets = expenseCats.map((cat) => {
    const raw = catBudgetMap.get(cat.id);
    const convertedLimit = raw
      ? convertMinor(raw.limitMinor, raw.currency, preferredCurrency, fxInfo).convertedMinor
      : null;
    if (convertedLimit !== null) totalCategoryLimitsMinor += convertedLimit;
    const spentMinor = expensesByCatId.get(cat.id) ?? 0;
    const remainingMinor = convertedLimit !== null ? convertedLimit - spentMinor : null;
    const usagePct =
      convertedLimit && convertedLimit > 0
        ? Number(((spentMinor / convertedLimit) * 100).toFixed(1))
        : 0;

    return {
      categoryId: cat.id,
      categoryName: cat.name,
      categoryColor: cat.color,
      limitMinor: raw?.limitMinor ?? null,
      originalCurrency: raw?.currency ?? null,
      convertedLimitMinor: convertedLimit,
      spentMinor,
      remainingMinor,
      usagePct,
      status: resolveStatus(convertedLimit, spentMinor, usagePct),
    };
  });

  return {
    year,
    month,
    displayCurrency: preferredCurrency,
    overallBudget: {
      id: overall.id,
      limitMinor: overall.limitMinor,
      currency: overall.currency,
      convertedLimitMinor: overallLimit,
      spentMinor: totalSpentMinor,
      remainingMinor: overallRemaining,
      usagePct: overallUsage,
      status: resolveStatus(overallLimit, totalSpentMinor, overallUsage),
    },
    categoryBudgets,
    totalCategoryLimitsMinor,
  };
}

export function computeSavingsGoals(
  db: DatabaseSync,
  userId: string,
  fxInfo: FxRateInfo
): SavingsGoalRecord[] {
  const { preferredCurrency } = getUserDisplayPreferences(db, userId);

  const goals = db
    .prepare(
      `SELECT id, title, category_tag, target_amount_minor, saved_amount_minor, currency, target_date, status, created_at
       FROM savings_goals
       WHERE user_id = ?
       ORDER BY CASE WHEN status = 'active' THEN 0 ELSE 1 END, target_date ASC, created_at DESC`
    )
    .all(userId) as Array<{
    id: string;
    title: string;
    category_tag: string;
    target_amount_minor: number;
    saved_amount_minor: number;
    currency: CurrencyCode;
    target_date: string;
    status: 'active' | 'completed';
    created_at: string;
  }>;

  const contribRows = db
    .prepare(
      `SELECT id, goal_id, amount_minor, currency, contribution_date, note, created_at
       FROM savings_contributions
       WHERE user_id = ?
       ORDER BY contribution_date DESC, created_at DESC`
    )
    .all(userId) as Array<{
    id: string;
    goal_id: string;
    amount_minor: number;
    currency: CurrencyCode;
    contribution_date: string;
    note: string;
    created_at: string;
  }>;

  const contribByGoal = new Map<string, SavingsContributionRecord[]>();
  for (const c of contribRows) {
    const conv = convertMinor(c.amount_minor, c.currency, preferredCurrency, fxInfo);
    const list = contribByGoal.get(c.goal_id) ?? [];
    list.push({
      id: c.id,
      goalId: c.goal_id,
      amountMinor: c.amount_minor,
      currency: c.currency,
      convertedAmountMinor: conv.convertedMinor,
      contributionDate: c.contribution_date,
      note: c.note,
      createdAt: c.created_at,
    });
    contribByGoal.set(c.goal_id, list);
  }

  const now = new Date();

  return goals.map((g) => {
    const targetConv = convertMinor(g.target_amount_minor, g.currency, preferredCurrency, fxInfo);
    const savedConv = convertMinor(g.saved_amount_minor, g.currency, preferredCurrency, fxInfo);
    const remainingMinor = Math.max(0, targetConv.convertedMinor - savedConv.convertedMinor);
    const progressPct =
      targetConv.convertedMinor > 0
        ? Math.min(100, Number(((savedConv.convertedMinor / targetConv.convertedMinor) * 100).toFixed(1)))
        : 0;

    const targetDt = new Date(`${g.target_date}T00:00:00Z`);
    const monthsDiff =
      (targetDt.getUTCFullYear() - now.getUTCFullYear()) * 12 +
      (targetDt.getUTCMonth() - now.getUTCMonth());
    const monthsRemaining = Math.max(0, monthsDiff);
    const estimatedMonthlyRequiredMinor =
      remainingMinor === 0 ? 0 : Math.ceil(remainingMinor / Math.max(1, monthsRemaining));

    return {
      id: g.id,
      title: g.title,
      categoryTag: g.category_tag,
      targetAmountMinor: g.target_amount_minor,
      savedAmountMinor: g.saved_amount_minor,
      currency: g.currency,
      convertedTargetMinor: targetConv.convertedMinor,
      convertedSavedMinor: savedConv.convertedMinor,
      remainingMinor,
      displayCurrency: preferredCurrency,
      isConverted: targetConv.isConverted,
      progressPct,
      targetDate: g.target_date,
      estimatedMonthlyRequiredMinor,
      monthsRemaining,
      status: g.status,
      contributions: contribByGoal.get(g.id) ?? [],
      createdAt: g.created_at,
    };
  });
}

export function computeAnalytics(
  db: DatabaseSync,
  userId: string,
  year: number,
  month: number,
  fxInfo: FxRateInfo
): AnalyticsResponse {
  const { preferredCurrency } = getUserDisplayPreferences(db, userId);
  const { start, end, daysInMonth } = getMonthDateBounds(year, month);
  const monthTxs = getTransactionsInRange(db, userId, start, end, preferredCurrency, fxInfo);

  let totalMonthlyExpensesMinor = 0;
  let totalMonthlyIncomeMinor = 0;
  let maxTxDay = 1;

  const dailyExpenseMap = new Map<string, number>();
  for (let d = 1; d <= daysInMonth; d++) {
    const dt = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    dailyExpenseMap.set(dt, 0);
  }

  for (const tx of monthTxs) {
    if (tx.type === 'transfer') continue;
    if (tx.type === 'income') {
      totalMonthlyIncomeMinor += tx.convertedAmountMinor;
    } else if (tx.type === 'expense') {
      totalMonthlyExpensesMinor += tx.convertedAmountMinor;
      dailyExpenseMap.set(
        tx.transactionDate,
        (dailyExpenseMap.get(tx.transactionDate) ?? 0) + tx.convertedAmountMinor
      );
      const dayNum = Number(tx.transactionDate.slice(8, 10));
      if (dayNum > maxTxDay) maxTxDay = dayNum;
    }
  }

  const categoryPieData = computeCategoryBreakdown(
    db,
    userId,
    year,
    month,
    monthTxs,
    totalMonthlyExpensesMinor,
    preferredCurrency,
    fxInfo
  );

  const highestSpendingCategory =
    categoryPieData.length > 0
      ? {
          name: categoryPieData[0].categoryName,
          amountMinor: categoryPieData[0].amountMinor,
          percentage: categoryPieData[0].percentage,
        }
      : null;

  const lowestSpendingCategory =
    categoryPieData.length > 0
      ? {
          name: categoryPieData[categoryPieData.length - 1].categoryName,
          amountMinor: categoryPieData[categoryPieData.length - 1].amountMinor,
          percentage: categoryPieData[categoryPieData.length - 1].percentage,
        }
      : null;

  const now = new Date();
  const isCurrentMonth = now.getFullYear() === year && now.getMonth() + 1 === month;
  const effectiveDays = isCurrentMonth
    ? Math.min(daysInMonth, Math.max(now.getDate(), maxTxDay, 1))
    : daysInMonth;

  const averageDailyExpensesMinor = Math.round(totalMonthlyExpensesMinor / Math.max(1, effectiveDays));
  const effectiveWeeks = Math.max(1, effectiveDays / 7);
  const averageWeeklyExpensesMinor = Math.round(totalMonthlyExpensesMinor / effectiveWeeks);

  const incomeSpentPct =
    totalMonthlyIncomeMinor > 0
      ? Number(((totalMonthlyExpensesMinor / totalMonthlyIncomeMinor) * 100).toFixed(1))
      : 0;
  const incomeSavedPct =
    totalMonthlyIncomeMinor > 0
      ? Number((((totalMonthlyIncomeMinor - totalMonthlyExpensesMinor) / totalMonthlyIncomeMinor) * 100).toFixed(1))
      : 0;

  const prev = getPreviousMonth(year, month);
  const prevBounds = getMonthDateBounds(prev.year, prev.month);
  const prevTxs = getTransactionsInRange(
    db,
    userId,
    prevBounds.start,
    prevBounds.end,
    preferredCurrency,
    fxInfo
  );

  let prevExpensesMinor = 0;
  let prevHasTx = false;
  for (const tx of prevTxs) {
    if (tx.type === 'expense') {
      prevExpensesMinor += tx.convertedAmountMinor;
      prevHasTx = true;
    }
  }

  const momExpenseChangeMinor = prevHasTx ? totalMonthlyExpensesMinor - prevExpensesMinor : null;
  const momExpenseChangePct =
    prevHasTx && prevExpensesMinor > 0
      ? Number((((totalMonthlyExpensesMinor - prevExpensesMinor) / prevExpensesMinor) * 100).toFixed(1))
      : null;

  const progress = computeMonthlyProgress(db, userId, year, fxInfo);
  let cumulativeSavings = 0;
  const monthlyIncomeVsExpense = progress.rows.map((r) => {
    cumulativeSavings += r.savingsMinor;
    return {
      month: r.month,
      monthLabel: SHORT_MONTH_NAMES[r.month - 1],
      incomeMinor: r.incomeMinor,
      expensesMinor: r.expensesMinor,
      savingsMinor: r.savingsMinor,
      cumulativeSavingsMinor: cumulativeSavings,
    };
  });

  let cumulativeExp = 0;
  const spendingTrendLine = Array.from(dailyExpenseMap.entries()).map(([date, exp]) => {
    cumulativeExp += exp;
    return {
      label: String(Number(date.slice(8, 10))),
      date,
      expensesMinor: exp,
      cumulativeExpensesMinor: cumulativeExp,
    };
  });

  return {
    year,
    month,
    displayCurrency: preferredCurrency,
    fxInfo,
    kpis: {
      totalMonthlyExpensesMinor,
      totalMonthlyIncomeMinor,
      highestSpendingCategory,
      lowestSpendingCategory,
      averageDailyExpensesMinor,
      averageWeeklyExpensesMinor,
      incomeSpentPct,
      incomeSavedPct,
      momExpenseChangeMinor,
      momExpenseChangePct,
    },
    categoryPieData,
    monthlyIncomeVsExpense,
    spendingTrendLine,
  };
}

export function computeSmartInsights(
  db: DatabaseSync,
  userId: string,
  year: number,
  month: number,
  fxInfo: FxRateInfo
): SmartInsight[] {
  const { preferredCurrency } = getUserDisplayPreferences(db, userId);
  const { start, end, daysInMonth } = getMonthDateBounds(year, month);
  const prev = getPreviousMonth(year, month);
  const prevBounds = getMonthDateBounds(prev.year, prev.month);

  const currTxs = getTransactionsInRange(db, userId, start, end, preferredCurrency, fxInfo);
  const prevTxs = getTransactionsInRange(
    db,
    userId,
    prevBounds.start,
    prevBounds.end,
    preferredCurrency,
    fxInfo
  );

  const insights: SmartInsight[] = [];

  let currIncome = 0;
  let currExpenses = 0;
  const currCatTotals = new Map<string, number>();
  let firstHalfSpend = 0;
  let secondHalfSpend = 0;

  for (const tx of currTxs) {
    if (tx.type === 'income') currIncome += tx.convertedAmountMinor;
    else if (tx.type === 'expense') {
      currExpenses += tx.convertedAmountMinor;
      currCatTotals.set(
        tx.categoryName,
        (currCatTotals.get(tx.categoryName) ?? 0) + tx.convertedAmountMinor
      );
      const dayNum = Number(tx.transactionDate.slice(8, 10));
      if (dayNum <= 15) firstHalfSpend += tx.convertedAmountMinor;
      else secondHalfSpend += tx.convertedAmountMinor;
    }
  }

  let prevIncome = 0;
  let prevExpenses = 0;
  const prevCatTotals = new Map<string, number>();
  for (const tx of prevTxs) {
    if (tx.type === 'income') prevIncome += tx.convertedAmountMinor;
    else if (tx.type === 'expense') {
      prevExpenses += tx.convertedAmountMinor;
      prevCatTotals.set(
        tx.categoryName,
        (prevCatTotals.get(tx.categoryName) ?? 0) + tx.convertedAmountMinor
      );
    }
  }

  const currSavings = currIncome - currExpenses;
  const prevSavings = prevIncome - prevExpenses;
  const monthLabel = `${MONTH_NAMES[month - 1]} ${year}`;
  const prevMonthLabel = `${MONTH_NAMES[prev.month - 1]} ${prev.year}`;

  if (currTxs.length === 0) {
    insights.push({
      id: 'empty-month',
      category: 'spending',
      severity: 'info',
      title: `No transactions yet for ${monthLabel}`,
      message:
        'Record your income and daily expenses to unlock real-time spending comparisons, category leaders, and budget pacing insights.',
    });
    return insights;
  }

  // 1. Highest spending category
  if (currExpenses > 0 && currCatTotals.size > 0) {
    const sorted = Array.from(currCatTotals.entries()).sort((a, b) => b[1] - a[1]);
    const [topCat, topAmt] = sorted[0];
    const pct = ((topAmt / currExpenses) * 100).toFixed(1);
    insights.push({
      id: 'top-category',
      category: 'category',
      severity: Number(pct) >= 45 ? 'warning' : 'info',
      title: `${topCat} is your highest spending category`,
      message: `You spent ${formatMinorSimple(topAmt, preferredCurrency)} on ${topCat} in ${monthLabel}, representing ${pct}% of your total monthly expenses.`,
    });
  }

  // 2. Category MoM comparison (largest increase)
  let biggestSpike: { cat: string; delta: number; pct: number } | null = null;
  for (const [cat, currAmt] of currCatTotals.entries()) {
    const prevAmt = prevCatTotals.get(cat) ?? 0;
    if (prevAmt > 0 && currAmt > prevAmt) {
      const delta = currAmt - prevAmt;
      const pct = (delta / prevAmt) * 100;
      if (!biggestSpike || delta > biggestSpike.delta) {
        biggestSpike = { cat, delta, pct };
      }
    }
  }
  if (biggestSpike && biggestSpike.pct >= 10) {
    insights.push({
      id: 'category-mom-spike',
      category: 'spending',
      severity: biggestSpike.pct >= 35 ? 'warning' : 'info',
      title: `Higher ${biggestSpike.cat} spending vs ${prevMonthLabel}`,
      message: `You spent ${formatMinorSimple(biggestSpike.delta, preferredCurrency)} (${biggestSpike.pct.toFixed(1)}%) more on ${biggestSpike.cat} in ${monthLabel} compared to ${prevMonthLabel}.`,
    });
  }

  // 3. Savings MoM comparison
  if (prevTxs.length > 0 && prevSavings > 0 && currIncome > 0) {
    const diff = currSavings - prevSavings;
    const pct = Number(((diff / prevSavings) * 100).toFixed(1));
    if (diff > 0) {
      insights.push({
        id: 'savings-growth',
        category: 'savings',
        severity: 'positive',
        title: `Savings increased by ${pct}%`,
        message: `Your net savings reached ${formatMinorSimple(currSavings, preferredCurrency)}, up by ${formatMinorSimple(diff, preferredCurrency)} compared to ${prevMonthLabel}.`,
      });
    } else if (diff < 0) {
      insights.push({
        id: 'savings-drop',
        category: 'savings',
        severity: 'warning',
        title: `Savings decreased by ${Math.abs(pct)}%`,
        message: `Your net savings of ${formatMinorSimple(currSavings, preferredCurrency)} are ${formatMinorSimple(Math.abs(diff), preferredCurrency)} lower than ${prevMonthLabel}.`,
      });
    }
  } else if (currIncome > 0 && currSavings > 0) {
    const rate = ((currSavings / currIncome) * 100).toFixed(1);
    insights.push({
      id: 'savings-rate',
      category: 'savings',
      severity: Number(rate) >= 20 ? 'positive' : 'info',
      title: `Saving ${rate}% of monthly income`,
      message: `You retained ${formatMinorSimple(currSavings, preferredCurrency)} out of ${formatMinorSimple(currIncome, preferredCurrency)} income in ${monthLabel}.`,
    });
  } else if (currExpenses > currIncome) {
    insights.push({
      id: 'deficit-warning',
      category: 'savings',
      severity: 'alert',
      title: 'Expenses exceed income this month',
      message: `Your expenses (${formatMinorSimple(currExpenses, preferredCurrency)}) exceed recorded income (${formatMinorSimple(currIncome, preferredCurrency)}) by ${formatMinorSimple(currExpenses - currIncome, preferredCurrency)}.`,
    });
  }

  // 4. Budget utilization insight
  const budget = getOverallMonthlyBudget(db, userId, year, month, preferredCurrency, fxInfo);
  if (budget.convertedLimitMinor !== null && budget.convertedLimitMinor > 0) {
    const usagePct = Number(((currExpenses / budget.convertedLimitMinor) * 100).toFixed(1));
    if (currExpenses > budget.convertedLimitMinor) {
      insights.push({
        id: 'budget-exceeded',
        category: 'budget',
        severity: 'alert',
        title: `Monthly budget exceeded (${usagePct}%)`,
        message: `You have spent ${formatMinorSimple(currExpenses, preferredCurrency)} against your ${formatMinorSimple(budget.convertedLimitMinor, preferredCurrency)} budget, exceeding your limit by ${formatMinorSimple(currExpenses - budget.convertedLimitMinor, preferredCurrency)}.`,
      });
    } else if (usagePct >= 75) {
      insights.push({
        id: 'budget-approaching',
        category: 'budget',
        severity: usagePct >= 90 ? 'alert' : 'warning',
        title: `You have used ${usagePct}% of your monthly budget`,
        message: `${formatMinorSimple(budget.convertedLimitMinor - currExpenses, preferredCurrency)} remains in your ${monthLabel} spending limit.`,
      });
    } else {
      insights.push({
        id: 'budget-healthy',
        category: 'budget',
        severity: 'positive',
        title: `On track with ${usagePct}% budget used`,
        message: `You still have ${formatMinorSimple(budget.convertedLimitMinor - currExpenses, preferredCurrency)} remaining within your ${monthLabel} budget.`,
      });
    }
  }

  // 5. Intra-month daily spending pace
  if (firstHalfSpend > 0 && secondHalfSpend > 0) {
    const firstAvg = Math.round(firstHalfSpend / 15);
    const secondDays = Math.max(1, daysInMonth - 15);
    const secondAvg = Math.round(secondHalfSpend / secondDays);
    if (secondAvg > firstAvg * 1.2) {
      insights.push({
        id: 'daily-pace-up',
        category: 'trend',
        severity: 'warning',
        title: 'Average daily spending is accelerating',
        message: `Daily spending averaged ${formatMinorSimple(secondAvg, preferredCurrency)} in the second half of ${monthLabel}, up from ${formatMinorSimple(firstAvg, preferredCurrency)} in the first half.`,
      });
    } else if (secondAvg < firstAvg * 0.85) {
      insights.push({
        id: 'daily-pace-down',
        category: 'trend',
        severity: 'positive',
        title: 'Daily spending pace cooled down',
        message: `Daily spending averaged ${formatMinorSimple(secondAvg, preferredCurrency)} in the second half of ${monthLabel}, down from ${formatMinorSimple(firstAvg, preferredCurrency)} earlier in the month.`,
      });
    }
  }

  // 6. Savings goals momentum
  const goals = computeSavingsGoals(db, userId, fxInfo);
  const activeGoals = goals.filter((g) => g.status === 'active');
  if (activeGoals.length > 0) {
    const totalTarget = activeGoals.reduce((acc, g) => acc + g.convertedTargetMinor, 0);
    const totalSaved = activeGoals.reduce((acc, g) => acc + g.convertedSavedMinor, 0);
    const pct = totalTarget > 0 ? ((totalSaved / totalTarget) * 100).toFixed(1) : '0.0';
    insights.push({
      id: 'goals-momentum',
      category: 'savings',
      severity: Number(pct) >= 50 ? 'positive' : 'info',
      title: `Active savings goals at ${pct}% progress`,
      message: `Across ${activeGoals.length} active goal${activeGoals.length > 1 ? 's' : ''}, you have saved ${formatMinorSimple(totalSaved, preferredCurrency)} toward ${formatMinorSimple(totalTarget, preferredCurrency)}.`,
    });
  }

  return insights;
}

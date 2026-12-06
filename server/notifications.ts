import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  computeBudgetSummary,
  computeSavingsGoals,
  formatMinorSimple,
  getMonthDateBounds,
  getPreviousMonth,
  getUserDisplayPreferences,
} from './finance.ts';
import { convertMinor } from './fx.ts';
import type { CurrencyCode, FxRateInfo } from '../shared/types.ts';

function insertNotificationOnce(
  db: DatabaseSync,
  userId: string,
  dedupeKey: string,
  type: string,
  title: string,
  message: string,
  severity: 'info' | 'success' | 'warning' | 'danger'
): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO notifications
     (id, user_id, type, dedupe_key, title, message, severity, is_read, metadata_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, '{}', ?)`
  ).run(crypto.randomUUID(), userId, type, dedupeKey, title, message, severity, now);
}

export function evaluateUserNotifications(
  db: DatabaseSync,
  userId: string,
  year: number,
  month: number,
  fxInfo: FxRateInfo
): void {
  const prefRow = db
    .prepare(
      `SELECT notify_budget_75, notify_budget_90, notify_budget_100,
              notify_unusual_spend, notify_savings_milestone, notify_monthly_summary
       FROM user_preferences WHERE user_id = ?`
    )
    .get(userId) as
    | {
        notify_budget_75: number;
        notify_budget_90: number;
        notify_budget_100: number;
        notify_unusual_spend: number;
        notify_savings_milestone: number;
        notify_monthly_summary: number;
      }
    | undefined;

  if (!prefRow) return;

  const { preferredCurrency } = getUserDisplayPreferences(db, userId);
  const budgetSummary = computeBudgetSummary(db, userId, year, month, fxInfo);
  const monthTag = `${year}-${String(month).padStart(2, '0')}`;

  // 1. Overall budget thresholds (75%, 90%, 100%)
  const overall = budgetSummary.overallBudget;
  if (overall.convertedLimitMinor && overall.convertedLimitMinor > 0) {
    if (overall.usagePct >= 100 && prefRow.notify_budget_100) {
      insertNotificationOnce(
        db,
        userId,
        `overall_budget:${monthTag}:100`,
        'budget_exceeded',
        `Monthly budget exceeded (${overall.usagePct}%)`,
        `Spending for ${monthTag} reached ${formatMinorSimple(overall.spentMinor, preferredCurrency)} against your ${formatMinorSimple(overall.convertedLimitMinor, preferredCurrency)} monthly limit.`,
        'danger'
      );
    } else if (overall.usagePct >= 90 && prefRow.notify_budget_90) {
      insertNotificationOnce(
        db,
        userId,
        `overall_budget:${monthTag}:90`,
        'budget_warning',
        `Monthly budget at ${overall.usagePct}%`,
        `You are approaching your ${monthTag} limit with ${formatMinorSimple(overall.remainingMinor ?? 0, preferredCurrency)} remaining.`,
        'warning'
      );
    } else if (overall.usagePct >= 75 && prefRow.notify_budget_75) {
      insertNotificationOnce(
        db,
        userId,
        `overall_budget:${monthTag}:75`,
        'budget_warning',
        `Monthly budget reached ${overall.usagePct}%`,
        `You have used ${overall.usagePct}% of your ${monthTag} overall budget.`,
        'warning'
      );
    }
  }

  // 2. Category budget thresholds
  for (const cb of budgetSummary.categoryBudgets) {
    if (!cb.convertedLimitMinor || cb.convertedLimitMinor <= 0) continue;
    if (cb.usagePct >= 100 && prefRow.notify_budget_100) {
      insertNotificationOnce(
        db,
        userId,
        `cat_budget:${monthTag}:${cb.categoryId}:100`,
        'category_budget_exceeded',
        `${cb.categoryName} budget exceeded`,
        `${cb.categoryName} expenses hit ${formatMinorSimple(cb.spentMinor, preferredCurrency)} vs ${formatMinorSimple(cb.convertedLimitMinor, preferredCurrency)} limit (${cb.usagePct}%).`,
        'danger'
      );
    } else if (cb.usagePct >= 90 && prefRow.notify_budget_90) {
      insertNotificationOnce(
        db,
        userId,
        `cat_budget:${monthTag}:${cb.categoryId}:90`,
        'category_budget_warning',
        `${cb.categoryName} budget at ${cb.usagePct}%`,
        `Only ${formatMinorSimple(cb.remainingMinor ?? 0, preferredCurrency)} remaining in your ${cb.categoryName} budget for ${monthTag}.`,
        'warning'
      );
    } else if (cb.usagePct >= 75 && prefRow.notify_budget_75) {
      insertNotificationOnce(
        db,
        userId,
        `cat_budget:${monthTag}:${cb.categoryId}:75`,
        'category_budget_warning',
        `${cb.categoryName} budget at ${cb.usagePct}%`,
        `Your ${cb.categoryName} expenses have used ${cb.usagePct}% of this month's category limit.`,
        'info'
      );
    }
  }

  // 3. Unusual spending spike vs previous month (>40% increase and meaningful amount)
  if (prefRow.notify_unusual_spend) {
    const prev = getPreviousMonth(year, month);
    const currBounds = getMonthDateBounds(year, month);
    const prevBounds = getMonthDateBounds(prev.year, prev.month);

    const currSpend = db
      .prepare(
        `SELECT amount_minor, currency FROM transactions
         WHERE user_id = ? AND type = 'expense' AND transaction_date >= ? AND transaction_date <= ?`
      )
      .all(userId, currBounds.start, currBounds.end) as Array<{ amount_minor: number; currency: CurrencyCode }>;

    const prevSpend = db
      .prepare(
        `SELECT amount_minor, currency FROM transactions
         WHERE user_id = ? AND type = 'expense' AND transaction_date >= ? AND transaction_date <= ?`
      )
      .all(userId, prevBounds.start, prevBounds.end) as Array<{ amount_minor: number; currency: CurrencyCode }>;

    const currTotal = currSpend.reduce(
      (sum, r) => sum + convertMinor(r.amount_minor, r.currency, preferredCurrency, fxInfo).convertedMinor,
      0
    );
    const prevTotal = prevSpend.reduce(
      (sum, r) => sum + convertMinor(r.amount_minor, r.currency, preferredCurrency, fxInfo).convertedMinor,
      0
    );

    if (prevTotal > 0 && currTotal > prevTotal * 1.4) {
      const pct = (((currTotal - prevTotal) / prevTotal) * 100).toFixed(1);
      insertNotificationOnce(
        db,
        userId,
        `unusual_spend:${monthTag}`,
        'unusual_spending',
        `Unusual spending increase (+${pct}%)`,
        `Your ${monthTag} expenses (${formatMinorSimple(currTotal, preferredCurrency)}) are ${pct}% higher than last month (${formatMinorSimple(prevTotal, preferredCurrency)}).`,
        'warning'
      );
    }
  }

  // 4. Savings goal milestones (50%, 75%, 100%)
  if (prefRow.notify_savings_milestone) {
    const goals = computeSavingsGoals(db, userId, fxInfo);
    for (const g of goals) {
      if (g.progressPct >= 100) {
        insertNotificationOnce(
          db,
          userId,
          `goal:${g.id}:100`,
          'savings_goal_completed',
          `Goal achieved: ${g.title}!`,
          `Congratulations! You reached 100% of your ${formatMinorSimple(g.convertedTargetMinor, preferredCurrency)} target for "${g.title}".`,
          'success'
        );
      } else if (g.progressPct >= 75) {
        insertNotificationOnce(
          db,
          userId,
          `goal:${g.id}:75`,
          'savings_goal_progress',
          `75%+ milestone on "${g.title}"`,
          `You are ${g.progressPct}% of the way to "${g.title}" with ${formatMinorSimple(g.remainingMinor, preferredCurrency)} to go.`,
          'success'
        );
      } else if (g.progressPct >= 50) {
        insertNotificationOnce(
          db,
          userId,
          `goal:${g.id}:50`,
          'savings_goal_progress',
          `Halfway to "${g.title}"!`,
          `You have saved ${g.progressPct}% (${formatMinorSimple(g.convertedSavedMinor, preferredCurrency)}) toward "${g.title}".`,
          'info'
        );
      }
    }
  }

  // 5. Previous completed month financial summary availability
  if (prefRow.notify_monthly_summary) {
    const now = new Date();
    const prev = getPreviousMonth(now.getFullYear(), now.getMonth() + 1);
    const prevBounds = getMonthDateBounds(prev.year, prev.month);
    const prevCount = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM transactions
         WHERE user_id = ? AND transaction_date >= ? AND transaction_date <= ?`
      )
      .get(userId, prevBounds.start, prevBounds.end) as { cnt: number };

    if (prevCount.cnt > 0) {
      const prevTag = `${prev.year}-${String(prev.month).padStart(2, '0')}`;
      insertNotificationOnce(
        db,
        userId,
        `monthly_summary:${prevTag}`,
        'monthly_summary',
        `Monthly summary ready for ${prevTag}`,
        `Your ${prevTag} financial report (${prevCount.cnt} transactions) is ready to review or export as PDF in Reports.`,
        'info'
      );
    }
  }
}

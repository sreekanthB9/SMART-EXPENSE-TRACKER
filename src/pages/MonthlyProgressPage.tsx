import React, { useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Eye,
  TrendingUp,
} from 'lucide-react';
import type {
  CurrencyCode,
  DashboardSummary,
  MonthlyProgressRow,
} from '../../shared/types.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useFinance } from '../context/FinanceContext.tsx';
import { apiRequest } from '../utils/api.ts';
import { formatCurrency, formatShortDate } from '../utils/currency.ts';
import { Modal } from '../components/common/UI.tsx';

export const MonthlyProgressPage: React.FC = () => {
  const { authState } = useAuth();
  const { selectedYear, setYearMonth, dataVersion, showToast } = useFinance();

  const [year, setYear] = useState(selectedYear);
  const [rows, setRows] = useState<MonthlyProgressRow[]>([]);
  const [currency, setCurrency] = useState<CurrencyCode>(
    authState?.preferences.preferredCurrency ?? 'INR'
  );
  const [loading, setLoading] = useState(true);

  const [detailMonth, setDetailMonth] = useState<MonthlyProgressRow | null>(null);
  const [detailData, setDetailData] = useState<DashboardSummary | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<{ year: number; displayCurrency: CurrencyCode; rows: MonthlyProgressRow[] }>(
      `/api/analytics/monthly-progress?year=${year}`
    )
      .then((res) => {
        if (!active) return;
        setRows(res.rows);
        setCurrency(res.displayCurrency);
      })
      .catch((err) => {
        if (active) {
          showToast(
            err instanceof Error ? err.message : 'Unable to load monthly progress',
            'error'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [year, dataVersion, authState?.preferences.preferredCurrency, showToast]);

  const handleOpenMonthDetail = async (row: MonthlyProgressRow) => {
    setDetailMonth(row);
    setDetailLoading(true);
    setDetailData(null);
    try {
      const res = await apiRequest<DashboardSummary>(
        `/api/analytics/dashboard?year=${row.year}&month=${row.month}`
      );
      setDetailData(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load month detail', 'error');
    } finally {
      setDetailLoading(false);
    }
  };

  const currentYear = new Date().getFullYear();
  const yearOptions: number[] = [];
  for (let y = currentYear - 5; y <= currentYear + 2; y++) yearOptions.push(y);

  const totalIncome = rows.reduce((a, r) => a + r.incomeMinor, 0);
  const totalExpenses = rows.reduce((a, r) => a + r.expensesMinor, 0);
  const totalSavings = totalIncome - totalExpenses;
  const yearlySavingsPct =
    totalIncome > 0 ? Number(((totalSavings / totalIncome) * 100).toFixed(1)) : 0;

  const badgeClass = (status: MonthlyProgressRow['budgetStatus']) => {
    if (status === 'Over Budget') {
      return 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300';
    }
    if (status === 'Near Limit') {
      return 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300';
    }
    if (status === 'Within Budget') {
      return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300';
    }
    return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400';
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white sm:text-2xl">
            Monthly Financial Progress — {year}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Compare all 12 months, track month-over-month expense shifts, and inspect individual monthly ledgers.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Reporting Year:
          </label>
          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-bold text-slate-900 shadow-2xs outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Annual Rollup Banner */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {year} Total Income
          </div>
          <div className="mt-1.5 text-xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatCurrency(totalIncome, currency)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {year} Total Expenses
          </div>
          <div className="mt-1.5 text-xl font-extrabold tabular-nums text-rose-600 dark:text-rose-400">
            {formatCurrency(totalExpenses, currency)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {year} Net Savings
          </div>
          <div
            className={`mt-1.5 text-xl font-extrabold tabular-nums ${
              totalSavings >= 0
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatCurrency(totalSavings, currency)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Annual Savings Rate
          </div>
          <div className="mt-1.5 flex items-center gap-1.5 text-xl font-extrabold tabular-nums text-slate-900 dark:text-white">
            <TrendingUp className="h-5 w-5 text-emerald-500" />
            {totalIncome > 0 ? `${yearlySavingsPct}%` : '—'}
          </div>
        </div>
      </div>

      {/* Desktop Table */}
      <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900 md:block">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading 12-month progress...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Month</th>
                  <th className="px-4 py-3 text-right">Income</th>
                  <th className="px-4 py-3 text-right">Expenses</th>
                  <th className="px-4 py-3 text-right">MoM Expense Δ</th>
                  <th className="px-4 py-3 text-right">Savings</th>
                  <th className="px-4 py-3 text-right">Savings %</th>
                  <th className="px-4 py-3">Budget Status</th>
                  <th className="px-4 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((r) => (
                  <tr
                    key={r.month}
                    onClick={() => handleOpenMonthDetail(r)}
                    className="cursor-pointer transition hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">
                      {r.monthLabel}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(r.incomeMinor, currency)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                      {formatCurrency(r.expensesMinor, currency)}
                    </td>
                    <td className="px-4 py-3 text-right text-xs tabular-nums">
                      {r.expenseChangeMinor === null ? (
                        <span className="text-slate-400">—</span>
                      ) : r.expenseChangeMinor > 0 ? (
                        <span className="inline-flex items-center gap-0.5 font-semibold text-rose-600 dark:text-rose-400">
                          <ArrowUpRight className="h-3.5 w-3.5" />
                          +{formatCurrency(r.expenseChangeMinor, currency)}
                          {r.expenseChangePct !== null ? ` (+${r.expenseChangePct}%)` : ''}
                        </span>
                      ) : r.expenseChangeMinor < 0 ? (
                        <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-600 dark:text-emerald-400">
                          <ArrowDownRight className="h-3.5 w-3.5" />
                          {formatCurrency(r.expenseChangeMinor, currency)}
                          {r.expenseChangePct !== null ? ` (${r.expenseChangePct}%)` : ''}
                        </span>
                      ) : (
                        <span className="text-slate-500">No change</span>
                      )}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-bold tabular-nums ${
                        r.savingsMinor >= 0
                          ? 'text-blue-600 dark:text-blue-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatCurrency(r.savingsMinor, currency)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                      {r.incomeMinor > 0 ? `${r.savingsPct}%` : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badgeClass(
                          r.budgetStatus
                        )}`}
                      >
                        {r.budgetStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenMonthDetail(r);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <Eye className="h-3.5 w-3.5" /> View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Mobile Card List */}
      <div className="space-y-3 md:hidden">
        {rows.map((r) => (
          <div
            key={r.month}
            onClick={() => handleOpenMonthDetail(r)}
            className="cursor-pointer rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <div className="text-base font-bold text-slate-900 dark:text-white">
                {r.monthLabel} {r.year}
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badgeClass(
                  r.budgetStatus
                )}`}
              >
                {r.budgetStatus}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
              <div>
                <div className="text-slate-500">Income</div>
                <div className="font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatCurrency(r.incomeMinor, currency)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Expenses</div>
                <div className="font-bold tabular-nums text-rose-600 dark:text-rose-400">
                  {formatCurrency(r.expensesMinor, currency)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Savings</div>
                <div className="font-bold tabular-nums text-blue-600 dark:text-blue-400">
                  {formatCurrency(r.savingsMinor, currency)}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Month Detail Modal */}
      <Modal
        open={Boolean(detailMonth)}
        onClose={() => setDetailMonth(null)}
        title={detailMonth ? `${detailMonth.monthLabel} ${detailMonth.year} — Breakdown` : ''}
        subtitle="Category spending, budget status, and recent entries"
        size="lg"
      >
        {detailLoading ? (
          <div className="py-8 text-center text-sm text-slate-500">Loading monthly details...</div>
        ) : detailData ? (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                <div className="text-[11px] text-slate-500">Income</div>
                <div className="mt-1 text-sm font-bold tabular-nums text-emerald-600">
                  {formatCurrency(detailData.totalIncomeMinor, detailData.displayCurrency)}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                <div className="text-[11px] text-slate-500">Expenses</div>
                <div className="mt-1 text-sm font-bold tabular-nums text-rose-600">
                  {formatCurrency(detailData.totalExpensesMinor, detailData.displayCurrency)}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                <div className="text-[11px] text-slate-500">Savings</div>
                <div className="mt-1 text-sm font-bold tabular-nums text-blue-600">
                  {formatCurrency(detailData.totalSavingsMinor, detailData.displayCurrency)}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                <div className="text-[11px] text-slate-500">Budget Limit</div>
                <div className="mt-1 text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                  {detailData.monthlyBudgetMinor !== null
                    ? formatCurrency(detailData.monthlyBudgetMinor, detailData.displayCurrency)
                    : 'Not Set'}
                </div>
              </div>
            </div>

            <div>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                Category Breakdown
              </h4>
              {detailData.categoryBreakdown.length === 0 ? (
                <p className="text-xs text-slate-500">No expenses recorded in this month.</p>
              ) : (
                <div className="space-y-2">
                  {detailData.categoryBreakdown.map((c) => (
                    <div key={c.categoryName} className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 font-medium">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: c.color }}
                        />
                        {c.categoryName} ({c.transactionCount})
                      </span>
                      <span className="font-bold tabular-nums">
                        {formatCurrency(c.amountMinor, detailData.displayCurrency)} ({c.percentage}%)
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                Transactions Preview
              </h4>
              {detailData.recentTransactions.length === 0 ? (
                <p className="text-xs text-slate-500">No transactions in this month.</p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {detailData.recentTransactions.map((tx) => (
                    <div key={tx.id} className="flex items-center justify-between px-3 py-2 text-xs">
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {tx.title}
                        </span>{' '}
                        <span className="text-slate-500">
                          • {tx.categoryName} • {formatShortDate(tx.transactionDate)}
                        </span>
                      </div>
                      <span
                        className={`font-bold tabular-nums ${
                          tx.type === 'income' ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {formatCurrency(tx.convertedAmountMinor, detailData.displayCurrency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  if (detailMonth) setYearMonth(detailMonth.year, detailMonth.month);
                  setDetailMonth(null);
                }}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Switch Active Month to {detailMonth?.monthLabel}
              </button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
};

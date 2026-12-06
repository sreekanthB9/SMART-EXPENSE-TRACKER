import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Landmark,
  Lightbulb,
  PiggyBank,
  Plus,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardSummary, SmartInsight } from '../../shared/types.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useFinance } from '../context/FinanceContext.tsx';
import { apiRequest } from '../utils/api.ts';
import { formatCurrency, formatShortDate, getMonthYearLabel } from '../utils/currency.ts';
import { AmountDisplay, EmptyState, MonthYearPicker } from '../components/common/UI.tsx';

interface DashboardResponse extends DashboardSummary {
  insights: SmartInsight[];
}

export const DashboardPage: React.FC = () => {
  const { authState } = useAuth();
  const {
    selectedYear,
    selectedMonth,
    setYearMonth,
    prevMonth,
    nextMonth,
    dataVersion,
    openAddTransaction,
    openEditTransaction,
    setActiveSection,
  } = useFinance();

  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    apiRequest<DashboardResponse>(
      `/api/analytics/dashboard?year=${selectedYear}&month=${selectedMonth}`
    )
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedYear, selectedMonth, dataVersion, authState?.preferences.preferredCurrency]);

  const monthTitle = getMonthYearLabel(selectedYear, selectedMonth);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="h-10 w-64 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-32 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800"
            />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
        {error}
      </div>
    );
  }

  if (!data) return null;

  const curr = data.displayCurrency;
  const budgetPct = Math.min(100, data.budgetUsagePercentage);
  const budgetBarColor =
    data.budgetUsagePercentage >= 100
      ? 'bg-rose-600'
      : data.budgetUsagePercentage >= 90
        ? 'bg-orange-500'
        : data.budgetUsagePercentage >= 75
          ? 'bg-amber-500'
          : 'bg-emerald-600';

  const summaryCards = [
    {
      label: 'Total Income',
      valueMinor: data.totalIncomeMinor,
      sub: `Received in ${monthTitle}`,
      icon: TrendingUp,
      accent: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-400',
      valueClass: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      label: 'Total Expenses',
      valueMinor: data.totalExpensesMinor,
      sub: `Spent in ${monthTitle}`,
      icon: TrendingDown,
      accent: 'text-rose-600 bg-rose-50 dark:bg-rose-950/60 dark:text-rose-400',
      valueClass: 'text-rose-600 dark:text-rose-400',
    },
    {
      label: 'Total Savings',
      valueMinor: data.totalSavingsMinor,
      sub:
        data.totalIncomeMinor > 0
          ? `Income − Expenses (${data.savingsPercentage}% saved)`
          : 'Income − Expenses',
      icon: PiggyBank,
      accent: 'text-blue-600 bg-blue-50 dark:bg-blue-950/60 dark:text-blue-400',
      valueClass:
        data.totalSavingsMinor >= 0
          ? 'text-blue-600 dark:text-blue-400'
          : 'text-rose-600 dark:text-rose-400',
    },
    {
      label: 'Available Balance',
      valueMinor: data.availableBalanceMinor,
      sub: `Opening (${formatCurrency(data.openingBalanceConvertedMinor, curr)}) + Net Cumulative`,
      icon: Landmark,
      accent: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 dark:text-indigo-400',
      valueClass: 'text-slate-900 dark:text-white',
    },
    {
      label: 'Monthly Budget',
      valueMinor: data.monthlyBudgetMinor ?? 0,
      isUnset: data.monthlyBudgetMinor === null,
      sub:
        data.monthlyBudgetMinor !== null
          ? `${data.budgetUsagePercentage}% utilized this month`
          : 'No monthly spending limit set',
      icon: Wallet,
      accent: 'text-amber-600 bg-amber-50 dark:bg-amber-950/60 dark:text-amber-400',
      valueClass: 'text-slate-900 dark:text-white',
      actionLabel: data.monthlyBudgetMinor === null ? 'Set Budget →' : 'Adjust →',
      onAction: () => setActiveSection('budgets'),
    },
    {
      label: 'Remaining Budget',
      valueMinor: data.remainingBudgetMinor ?? 0,
      isUnset: data.remainingBudgetMinor === null,
      sub:
        data.remainingBudgetMinor === null
          ? 'Configure a budget to track remaining room'
          : data.remainingBudgetMinor >= 0
            ? 'Safe spending room left'
            : 'Exceeded monthly budget limit',
      icon: AlertTriangle,
      accent:
        data.remainingBudgetMinor !== null && data.remainingBudgetMinor < 0
          ? 'text-rose-600 bg-rose-50 dark:bg-rose-950/60 dark:text-rose-400'
          : 'text-teal-600 bg-teal-50 dark:bg-teal-950/60 dark:text-teal-400',
      valueClass:
        data.remainingBudgetMinor !== null && data.remainingBudgetMinor < 0
          ? 'text-rose-600 dark:text-rose-400'
          : 'text-teal-600 dark:text-teal-400',
    },
  ];

  const chartSeries = data.dailySpendingSeries.map((d) => ({
    day: d.day,
    Expenses: d.expensesMinor / 100,
    Income: d.incomeMinor / 100,
  }));

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Header & Month Selector */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
            Financial Overview — {monthTitle}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Active reporting currency: <strong className="text-slate-700 dark:text-slate-200">{curr}</strong>
            {data.hasConvertedItems && (
              <span className="ml-2 rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                Includes FX-converted items @ 1 USD = ₹{data.fxInfo.usdToInr} ({data.fxInfo.source})
              </span>
            )}
          </p>
        </div>

        <MonthYearPicker
          year={selectedYear}
          month={selectedMonth}
          onChange={setYearMonth}
          onPrev={prevMonth}
          onNext={nextMonth}
        />
      </div>

      {/* 6 Required Financial Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs transition hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    {card.label}
                  </div>
                  <div className={`mt-2 text-2xl font-extrabold tabular-nums ${card.valueClass}`}>
                    {card.isUnset ? 'Not Set' : formatCurrency(card.valueMinor, curr)}
                  </div>
                </div>
                <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${card.accent}`}>
                  <Icon className="h-5 w-5" />
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>{card.sub}</span>
                {card.actionLabel && card.onAction && (
                  <button
                    type="button"
                    onClick={card.onAction}
                    className="shrink-0 font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                  >
                    {card.actionLabel}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Budget Utilization & Savings Progress Indicators */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Budget Utilization Indicator
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Alerts trigger automatically at 75%, 90%, and 100%
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveSection('budgets')}
              className="text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
            >
              Manage Budgets →
            </button>
          </div>

          {data.monthlyBudgetMinor !== null && data.monthlyBudgetMinor > 0 ? (
            <div className="mt-4 space-y-2.5">
              <div className="flex items-baseline justify-between text-sm">
                <span className="font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                  {formatCurrency(data.totalExpensesMinor, curr)} spent
                </span>
                <span className="text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400">
                  Limit: {formatCurrency(data.monthlyBudgetMinor, curr)} ({data.budgetUsagePercentage}%)
                </span>
              </div>
              <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${budgetBarColor}`}
                  style={{ width: `${budgetPct}%` }}
                />
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {(data.remainingBudgetMinor ?? 0) >= 0
                  ? `${formatCurrency(data.remainingBudgetMinor ?? 0, curr)} remaining within budget.`
                  : `Over budget by ${formatCurrency(Math.abs(data.remainingBudgetMinor ?? 0), curr)}.`}
              </div>
            </div>
          ) : (
            <div className="mt-4 flex items-center justify-between rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60">
              <span className="text-xs text-slate-600 dark:text-slate-300">
                No overall spending limit set for {monthTitle}.
              </span>
              <button
                type="button"
                onClick={() => setActiveSection('budgets')}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Set Monthly Limit
              </button>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Savings Progress Indicator
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Monthly savings rate &amp; cumulative savings goals progress
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveSection('goals')}
              className="text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
            >
              Savings Goals →
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/60">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Monthly Savings Rate
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                  {data.totalIncomeMinor > 0 ? `${data.savingsPercentage}%` : '—'}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">of income saved</span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div
                  className="h-full rounded-full bg-blue-600 transition-all"
                  style={{ width: `${Math.max(0, Math.min(100, data.savingsPercentage))}%` }}
                />
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/60">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                <Target className="h-3.5 w-3.5 text-emerald-600" />
                Goals Funded ({data.activeGoalsSummary.activeCount} active)
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                  {data.activeGoalsSummary.overallProgressPct}%
                </span>
                <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {formatCurrency(data.activeGoalsSummary.totalSavedMinor, curr)}
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all"
                  style={{ width: `${data.activeGoalsSummary.overallProgressPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Charts Row: Daily Income vs Spending & Category Breakdown */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900 xl:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Monthly Spending &amp; Income Overview
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Day-by-day activity across {monthTitle}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveSection('analytics')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
            >
              Deep Analytics <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartSeries} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                <defs>
                  <linearGradient id="dashExpGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#ef4444" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="dashIncGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} width={64} />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => [
                    formatCurrency(Math.round(Number(value) * 100), curr),
                    String(name),
                  ]}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid rgba(148,163,184,0.25)',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="Income"
                  stroke="#10b981"
                  strokeWidth={2}
                  fill="url(#dashIncGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="Expenses"
                  stroke="#ef4444"
                  strokeWidth={2}
                  fill="url(#dashExpGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Category Breakdown Donut */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Expense Breakdown
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">Top categories in {monthTitle}</p>

          {data.categoryBreakdown.length === 0 ? (
            <div className="flex h-56 items-center justify-center text-center text-xs text-slate-500 dark:text-slate-400">
              No expenses recorded for {monthTitle} yet.
            </div>
          ) : (
            <div className="mt-2 space-y-3">
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.categoryBreakdown}
                      dataKey="amountMinor"
                      nameKey="categoryName"
                      innerRadius={45}
                      outerRadius={72}
                      paddingAngle={2}
                    >
                      {data.categoryBreakdown.map((entry) => (
                        <Cell key={entry.categoryName} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: unknown) => formatCurrency(Number(val), curr)}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="max-h-28 space-y-1.5 overflow-y-auto pr-1">
                {data.categoryBreakdown.slice(0, 5).map((cat) => (
                  <div key={cat.categoryName} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 truncate">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                        {cat.categoryName}
                      </span>
                    </div>
                    <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatCurrency(cat.amountMinor, curr)} ({cat.percentage}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Recent Transactions & Smart Financial Insights */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900 xl:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Recent Transactions
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Latest entries in {monthTitle}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveSection('transactions')}
              className="text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
            >
              View All →
            </button>
          </div>

          {data.recentTransactions.length === 0 ? (
            <EmptyState
              icon={<Plus className="h-5 w-5" />}
              title={`No transactions in ${monthTitle}`}
              description="Add your income or daily expenses to start tracking your personal finances."
              action={
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => openAddTransaction('income')}
                    className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
                  >
                    + Add Income
                  </button>
                  <button
                    type="button"
                    onClick={() => openAddTransaction('expense')}
                    className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    + Add Expense
                  </button>
                </div>
              }
            />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.recentTransactions.map((tx) => {
                const isIncome = tx.type === 'income';
                return (
                  <div
                    key={tx.id}
                    onClick={() => openEditTransaction(tx)}
                    className="flex cursor-pointer items-center justify-between gap-3 py-3 transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          isIncome
                            ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
                            : 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
                        }`}
                      >
                        {isIncome ? (
                          <ArrowDownLeft className="h-4 w-4" />
                        ) : (
                          <ArrowUpRight className="h-4 w-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {tx.title}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {tx.categoryName} • {tx.paymentMethod} • {formatShortDate(tx.transactionDate)}
                        </div>
                      </div>
                    </div>

                    <div className="text-right">
                      <AmountDisplay
                        displayAmountMinor={tx.convertedAmountMinor}
                        displayCurrency={tx.displayCurrency}
                        originalAmountMinor={tx.amountMinor}
                        originalCurrency={tx.currency}
                        isConverted={tx.isConverted}
                        fxRateUsed={tx.fxRateUsed}
                        className={`text-sm font-bold ${
                          isIncome
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Smart Financial Insights Panel */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Smart Insights
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Calculated from your live data
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            {data.insights.slice(0, 4).map((ins) => {
              const badgeStyle =
                ins.severity === 'positive'
                  ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/50 dark:bg-emerald-950/30'
                  : ins.severity === 'alert'
                    ? 'border-rose-200 bg-rose-50/70 dark:border-rose-900/50 dark:bg-rose-950/30'
                    : ins.severity === 'warning'
                      ? 'border-amber-200 bg-amber-50/70 dark:border-amber-900/50 dark:bg-amber-950/30'
                      : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/50';

              return (
                <div key={ins.id} className={`rounded-xl border p-3.5 ${badgeStyle}`}>
                  <div className="flex items-start gap-2">
                    <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {ins.title}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {ins.message}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

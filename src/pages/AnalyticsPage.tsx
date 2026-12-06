import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Lightbulb,
  PieChart as PieIcon,
  Sparkles,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AnalyticsResponse, SmartInsight } from '../../shared/types.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useFinance } from '../context/FinanceContext.tsx';
import { apiRequest } from '../utils/api.ts';
import { formatCurrency, getMonthYearLabel } from '../utils/currency.ts';
import { EmptyState, MonthYearPicker } from '../components/common/UI.tsx';

interface AnalyticsOverviewResponse extends AnalyticsResponse {
  insights: SmartInsight[];
}

export const AnalyticsPage: React.FC = () => {
  const { authState } = useAuth();
  const {
    selectedYear,
    selectedMonth,
    setYearMonth,
    prevMonth,
    nextMonth,
    dataVersion,
    showToast,
  } = useFinance();

  const [data, setData] = useState<AnalyticsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<AnalyticsOverviewResponse>(
      `/api/analytics/overview?year=${selectedYear}&month=${selectedMonth}`
    )
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) {
          showToast(err instanceof Error ? err.message : 'Unable to load analytics', 'error');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedYear, selectedMonth, dataVersion, authState?.preferences.preferredCurrency, showToast]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="h-10 w-64 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
          ))}
        </div>
      </div>
    );
  }

  if (!data) return null;

  const curr = data.displayCurrency;
  const k = data.kpis;
  const monthTitle = getMonthYearLabel(selectedYear, selectedMonth);

  const barChartData = data.monthlyIncomeVsExpense.map((m) => ({
    month: m.monthLabel,
    Income: m.incomeMinor / 100,
    Expenses: m.expensesMinor / 100,
    MonthlySavings: m.savingsMinor / 100,
    CumulativeSavings: m.cumulativeSavingsMinor / 100,
  }));

  const lineChartData = data.spendingTrendLine.map((d) => ({
    day: d.label,
    DailySpend: d.expensesMinor / 100,
    CumulativeSpend: d.cumulativeExpensesMinor / 100,
  }));

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white sm:text-2xl">
            Expense Analytics — {monthTitle}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Interactive visualizations, spending ratios, and smart financial insights in {curr}.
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

      {/* 8 Analytics Metric Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Total Monthly Expenses
          </div>
          <div className="mt-1.5 text-2xl font-extrabold tabular-nums text-rose-600 dark:text-rose-400">
            {formatCurrency(k.totalMonthlyExpensesMinor, curr)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Income: {formatCurrency(k.totalMonthlyIncomeMinor, curr)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Highest Spending Category
          </div>
          <div className="mt-1.5 text-lg font-extrabold text-slate-900 dark:text-white">
            {k.highestSpendingCategory ? k.highestSpendingCategory.name : '—'}
          </div>
          <div className="mt-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {k.highestSpendingCategory
              ? `${formatCurrency(k.highestSpendingCategory.amountMinor, curr)} (${k.highestSpendingCategory.percentage}%)`
              : 'No expenses recorded'}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Lowest Spending Category
          </div>
          <div className="mt-1.5 text-lg font-extrabold text-slate-900 dark:text-white">
            {k.lowestSpendingCategory ? k.lowestSpendingCategory.name : '—'}
          </div>
          <div className="mt-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {k.lowestSpendingCategory
              ? `${formatCurrency(k.lowestSpendingCategory.amountMinor, curr)} (${k.lowestSpendingCategory.percentage}%)`
              : 'No expenses recorded'}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Month-over-Month Expense Change
          </div>
          <div className="mt-1.5 flex items-center gap-1.5 text-xl font-extrabold tabular-nums">
            {k.momExpenseChangePct !== null ? (
              <>
                {k.momExpenseChangePct > 0 ? (
                  <ArrowUp className="h-5 w-5 text-rose-500" />
                ) : (
                  <ArrowDown className="h-5 w-5 text-emerald-500" />
                )}
                <span
                  className={
                    k.momExpenseChangePct > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }
                >
                  {k.momExpenseChangePct > 0 ? '+' : ''}
                  {k.momExpenseChangePct}%
                </span>
              </>
            ) : (
              <span className="text-slate-400">N/A</span>
            )}
          </div>
          <div className="mt-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {k.momExpenseChangeMinor !== null
              ? `${k.momExpenseChangeMinor >= 0 ? '+' : ''}${formatCurrency(k.momExpenseChangeMinor, curr)} vs prior month`
              : 'Requires previous month data'}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Average Daily Expenses
          </div>
          <div className="mt-1.5 text-xl font-extrabold tabular-nums text-slate-900 dark:text-white">
            {formatCurrency(k.averageDailyExpensesMinor, curr)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Per active day</div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Average Weekly Expenses
          </div>
          <div className="mt-1.5 text-xl font-extrabold tabular-nums text-slate-900 dark:text-white">
            {formatCurrency(k.averageWeeklyExpensesMinor, curr)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">7-day pace</div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Income Spent
          </div>
          <div className="mt-1.5 text-2xl font-extrabold tabular-nums text-amber-600 dark:text-amber-400">
            {k.totalMonthlyIncomeMinor > 0 ? `${k.incomeSpentPct}%` : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Expenses / Income ratio
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Income Saved
          </div>
          <div className="mt-1.5 text-2xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
            {k.totalMonthlyIncomeMinor > 0 ? `${k.incomeSavedPct}%` : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Net retention ratio
          </div>
        </div>
      </div>

      {/* 4 Interactive Charts */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* 1. Pie Chart: Category-wise Expenses */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Category-wise Expense Distribution
          </h3>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            Share of total expenses across categories in {monthTitle}
          </p>
          {data.categoryPieData.length === 0 ? (
            <EmptyState
              icon={<PieIcon className="h-5 w-5" />}
              title="No expense data for this month"
              description="Record expenses in this month to view category distribution."
            />
          ) : (
            <div className="grid grid-cols-1 items-center gap-4 md:grid-cols-2">
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.categoryPieData}
                      dataKey="amountMinor"
                      nameKey="categoryName"
                      innerRadius={52}
                      outerRadius={88}
                      paddingAngle={2}
                    >
                      {data.categoryPieData.map((entry) => (
                        <Cell key={entry.categoryName} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: unknown) => formatCurrency(Number(val), curr)}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                {data.categoryPieData.map((cat) => (
                  <div key={cat.categoryName} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: cat.color }}
                      />
                      {cat.categoryName}
                    </span>
                    <span className="font-bold tabular-nums text-slate-900 dark:text-white">
                      {formatCurrency(cat.amountMinor, curr)} ({cat.percentage}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 2. Bar Chart: Monthly Income vs Expenses */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Monthly Income vs. Expenses ({selectedYear})
          </h3>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            12-month cashflow comparison
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barChartData} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} width={64} />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => [
                    formatCurrency(Math.round(Number(value) * 100), curr),
                    String(name),
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Income" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Expenses" fill="#ef4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 3. Line Chart: Spending Trend */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Daily &amp; Cumulative Spending Trend ({monthTitle})
          </h3>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            Daily outflow velocity and cumulative month burn
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={lineChartData} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} width={64} />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => [
                    formatCurrency(Math.round(Number(value) * 100), curr),
                    String(name),
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line
                  type="monotone"
                  dataKey="DailySpend"
                  name="Daily Spend"
                  stroke="#f97316"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="CumulativeSpend"
                  name="Cumulative Spend"
                  stroke="#6366f1"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 4. Savings Growth Chart */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Savings Growth Trajectory ({selectedYear})
          </h3>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            Monthly net savings &amp; year-to-date cumulative savings
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={barChartData} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
                <defs>
                  <linearGradient id="cumSavGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} width={64} />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => [
                    formatCurrency(Math.round(Number(value) * 100), curr),
                    String(name),
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area
                  type="monotone"
                  dataKey="CumulativeSavings"
                  name="Cumulative Savings"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  fill="url(#cumSavGrad)"
                />
                <Line
                  type="monotone"
                  dataKey="MonthlySavings"
                  name="Monthly Savings"
                  stroke="#10b981"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Full Smart Insights Section */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-amber-500" />
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Smart Financial Insights — {monthTitle}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Automatically derived from your actual recorded transactions, budgets, and savings goals.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {data.insights.map((ins) => {
            const border =
              ins.severity === 'positive'
                ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/50 dark:bg-emerald-950/30'
                : ins.severity === 'alert'
                  ? 'border-rose-200 bg-rose-50/70 dark:border-rose-900/50 dark:bg-rose-950/30'
                  : ins.severity === 'warning'
                    ? 'border-amber-200 bg-amber-50/70 dark:border-amber-900/50 dark:bg-amber-950/30'
                    : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/50';
            return (
              <div key={ins.id} className={`rounded-xl border p-4 ${border}`}>
                <div className="flex items-start gap-2.5">
                  <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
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
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Edit3,
  Plus,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  PAYMENT_METHODS,
  type PeriodSummaryTotals,
  type TransactionRecord,
} from '../../../shared/types.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useFinance } from '../../context/FinanceContext.tsx';
import { apiRequest } from '../../utils/api.ts';
import {
  formatCurrency,
  formatShortDate,
  getMonthYearLabel,
  todayIsoDate,
} from '../../utils/currency.ts';
import {
  AmountDisplay,
  ConfirmDialog,
  EmptyState,
  MonthYearPicker,
} from '../common/UI.tsx';

export const CashflowManager: React.FC<{ mode: 'income' | 'expense' }> = ({ mode }) => {
  const { authState } = useAuth();
  const {
    selectedYear,
    selectedMonth,
    setYearMonth,
    prevMonth,
    nextMonth,
    categories,
    dataVersion,
    invalidateData,
    openAddTransaction,
    openEditTransaction,
    showToast,
  } = useFinance();

  const isIncome = mode === 'income';
  const [periodSummary, setPeriodSummary] = useState<PeriodSummaryTotals | null>(null);
  const [items, setItems] = useState<TransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('all');
  const [paymentMethod, setPaymentMethod] = useState('all');
  const [sort, setSort] = useState<'newest' | 'oldest' | 'amount_desc' | 'amount_asc'>('newest');
  const [scopeMonthOnly, setScopeMonthOnly] = useState(true);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<TransactionRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const modeCategories = useMemo(
    () => categories.filter((c) => c.type === mode),
    [categories, mode]
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams({
      type: mode,
      sort,
      all: 'true',
    });

    if (categoryId !== 'all') params.set('categoryId', categoryId);
    if (paymentMethod !== 'all') params.set('paymentMethod', paymentMethod);
    if (search.trim()) params.set('search', search.trim());

    if (startDate || endDate) {
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
    } else if (scopeMonthOnly) {
      params.set('year', String(selectedYear));
      params.set('month', String(selectedMonth));
    } else {
      params.set('year', String(selectedYear));
    }

    Promise.all([
      apiRequest<PeriodSummaryTotals>(
        `/api/transactions/period-summary?type=${mode}&year=${selectedYear}&month=${selectedMonth}&referenceDate=${todayIsoDate()}`
      ),
      apiRequest<{ items: TransactionRecord[] }>(`/api/transactions?${params.toString()}`),
    ])
      .then(([summaryRes, listRes]) => {
        if (!active) return;
        setPeriodSummary(summaryRes);
        setItems(listRes.items);
      })
      .catch((err) => {
        if (active) {
          showToast(err instanceof Error ? err.message : 'Failed to load records', 'error');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    mode,
    selectedYear,
    selectedMonth,
    search,
    categoryId,
    paymentMethod,
    sort,
    scopeMonthOnly,
    startDate,
    endDate,
    dataVersion,
    authState?.preferences.preferredCurrency,
    showToast,
  ]);

  const categoryTotals = useMemo(() => {
    const map = new Map<string, { name: string; color: string; amountMinor: number; count: number }>();
    let grand = 0;
    for (const tx of items) {
      grand += tx.convertedAmountMinor;
      const existing = map.get(tx.categoryName);
      if (existing) {
        existing.amountMinor += tx.convertedAmountMinor;
        existing.count += 1;
      } else {
        map.set(tx.categoryName, {
          name: tx.categoryName,
          color: tx.categoryColor ?? '#64748b',
          amountMinor: tx.convertedAmountMinor,
          count: 1,
        });
      }
    }
    return Array.from(map.values())
      .map((c) => ({
        ...c,
        pct: grand > 0 ? Number(((c.amountMinor / grand) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.amountMinor - a.amountMinor);
  }, [items]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/transactions/${deleteTarget.id}`, { method: 'DELETE' });
      showToast(`${isIncome ? 'Income' : 'Expense'} deleted.`, 'info');
      setDeleteTarget(null);
      invalidateData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const currency =
    periodSummary?.displayCurrency ?? authState?.preferences.preferredCurrency ?? 'INR';
  const monthLabel = getMonthYearLabel(selectedYear, selectedMonth);

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white sm:text-2xl">
            {isIncome ? 'Income Management' : 'Expense Management'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {isIncome
              ? 'Record salary, freelancing, business, investments, and track daily to yearly earnings.'
              : 'Track daily expenses, filter by category or payment method, and monitor category-wise spending.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <MonthYearPicker
            year={selectedYear}
            month={selectedMonth}
            onChange={setYearMonth}
            onPrev={prevMonth}
            onNext={nextMonth}
          />
          <button
            type="button"
            onClick={() => openAddTransaction(mode)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            Add {isIncome ? 'Income' : 'Expense'}
          </button>
        </div>
      </div>

      {/* Daily / Weekly / Monthly / Yearly Period Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: `Today (${todayIsoDate()})`, val: periodSummary?.dailyMinor ?? 0 },
          { label: 'Last 7 Days (Weekly)', val: periodSummary?.weeklyMinor ?? 0 },
          { label: `Selected Month (${monthLabel})`, val: periodSummary?.monthlyMinor ?? 0 },
          { label: `Full Year (${selectedYear})`, val: periodSummary?.yearlyMinor ?? 0 },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
              <span>{card.label}</span>
              {isIncome ? (
                <TrendingUp className="h-4 w-4 text-emerald-500" />
              ) : (
                <TrendingDown className="h-4 w-4 text-rose-500" />
              )}
            </div>
            <div
              className={`mt-2 text-2xl font-extrabold tabular-nums ${
                isIncome
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatCurrency(card.val, currency)}
            </div>
          </div>
        ))}
      </div>

      {/* Category-wise Tracking Summary */}
      {categoryTotals.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
            Category-wise {isIncome ? 'Income' : 'Expense'} Breakdown ({items.length} entries)
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {categoryTotals.map((cat) => (
              <div
                key={cat.name}
                className="rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/50"
              >
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="flex items-center gap-2 text-slate-800 dark:text-slate-100">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: cat.color }}
                    />
                    {cat.name}
                  </span>
                  <span className="tabular-nums text-slate-500 dark:text-slate-400">
                    {cat.pct}% ({cat.count})
                  </span>
                </div>
                <div className="mt-1.5 text-base font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatCurrency(cat.amountMinor, currency)}
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${cat.pct}%`, backgroundColor: cat.color }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${mode} by title, category, or notes...`}
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm outline-hidden focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            aria-label="Filter by category"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            <option value="all">All Categories</option>
            {modeCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
            aria-label="Filter by payment method"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            <option value="all">All Payment Methods</option>
            {PAYMENT_METHODS.map((pm) => (
              <option key={pm} value={pm}>
                {pm}
              </option>
            ))}
          </select>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as any)}
            aria-label="Sort transactions"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="amount_desc">Highest Amount</option>
            <option value="amount_asc">Lowest Amount</option>
          </select>

          <button
            type="button"
            onClick={() => setScopeMonthOnly((v) => !v)}
            className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              scopeMonthOnly && !startDate && !endDate
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {scopeMonthOnly && !startDate && !endDate ? `${monthLabel}` : `Full Year ${selectedYear}`}
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
            <Calendar className="h-3.5 w-3.5" />
            <span>Custom range:</span>
          </div>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            aria-label="Start date"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
          <span className="text-slate-400">to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            aria-label="End date"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
          {(search || categoryId !== 'all' || paymentMethod !== 'all' || startDate || endDate) && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCategoryId('all');
                setPaymentMethod('all');
                setStartDate('');
                setEndDate('');
              }}
              className="font-semibold text-rose-600 hover:underline dark:text-rose-400"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Transactions Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading {mode} records...</div>
        ) : items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={isIncome ? <TrendingUp className="h-5 w-5" /> : <TrendingDown className="h-5 w-5" />}
              title={`No ${mode} entries match these filters`}
              description={`Record a new ${mode} transaction or broaden your date and category filters.`}
              action={
                <button
                  type="button"
                  onClick={() => openAddTransaction(mode)}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  + Add {isIncome ? 'Income' : 'Expense'}
                </button>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Name &amp; Notes</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Payment Method</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-slate-600 dark:text-slate-300">
                      {formatShortDate(tx.transactionDate)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{tx.title}</div>
                      {tx.description && (
                        <div className="mt-0.5 max-w-xs truncate text-xs text-slate-500 dark:text-slate-400">
                          {tx.description}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: tx.categoryColor ?? '#64748b' }}
                        />
                        {tx.categoryName}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                      {tx.paymentMethod}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <AmountDisplay
                        displayAmountMinor={tx.convertedAmountMinor}
                        displayCurrency={tx.displayCurrency}
                        originalAmountMinor={tx.amountMinor}
                        originalCurrency={tx.currency}
                        isConverted={tx.isConverted}
                        fxRateUsed={tx.fxRateUsed}
                        className={`font-bold ${
                          isIncome
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditTransaction(tx)}
                          aria-label={`Edit ${tx.title}`}
                          className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-emerald-600 dark:hover:bg-slate-800 dark:hover:text-emerald-400"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(tx)}
                          aria-label={`Delete ${tx.title}`}
                          className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title={`Delete ${isIncome ? 'Income' : 'Expense'}`}
        message={`Are you sure you want to permanently delete "${deleteTarget?.title ?? ''}"? All dashboard totals and budgets will recalculate automatically.`}
        busy={deleting}
      />
    </div>
  );
};

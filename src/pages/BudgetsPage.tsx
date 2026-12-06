import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Save,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import type { BudgetSummaryResponse } from '../../shared/types.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useFinance } from '../context/FinanceContext.tsx';
import { apiRequest } from '../utils/api.ts';
import {
  formatCurrency,
  getMonthYearLabel,
  minorToInputString,
  parseMajorToMinor,
} from '../utils/currency.ts';
import { MonthYearPicker } from '../components/common/UI.tsx';

export const BudgetsPage: React.FC = () => {
  const { authState } = useAuth();
  const {
    selectedYear,
    selectedMonth,
    setYearMonth,
    prevMonth,
    nextMonth,
    dataVersion,
    invalidateData,
    showToast,
  } = useFinance();

  const [data, setData] = useState<BudgetSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [overallInput, setOverallInput] = useState('');
  const [catInputs, setCatInputs] = useState<Record<string, string>>({});
  const [savingOverall, setSavingOverall] = useState(false);
  const [savingCategoryId, setSavingCategoryId] = useState<string | null>(null);
  const [copyingPrev, setCopyingPrev] = useState(false);

  const preferredCurrency = authState?.preferences.preferredCurrency ?? 'INR';

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<BudgetSummaryResponse>(
      `/api/budgets?year=${selectedYear}&month=${selectedMonth}`
    )
      .then((res) => {
        if (!active) return;
        setData(res);
        setOverallInput(
          res.overallBudget.convertedLimitMinor !== null
            ? minorToInputString(res.overallBudget.convertedLimitMinor)
            : ''
        );
        const nextCatInputs: Record<string, string> = {};
        for (const cb of res.categoryBudgets) {
          nextCatInputs[cb.categoryId] =
            cb.convertedLimitMinor !== null ? minorToInputString(cb.convertedLimitMinor) : '';
        }
        setCatInputs(nextCatInputs);
      })
      .catch((err) => {
        if (active) {
          showToast(err instanceof Error ? err.message : 'Unable to load budgets', 'error');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedYear, selectedMonth, dataVersion, preferredCurrency, showToast]);

  const handleSaveOverall = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = overallInput.trim();
    const minor = raw === '' ? 0 : parseMajorToMinor(raw);
    if (minor === null || minor < 0) {
      showToast('Enter a valid non-negative budget amount.', 'error');
      return;
    }

    setSavingOverall(true);
    try {
      const updated = await apiRequest<BudgetSummaryResponse>('/api/budgets/overall', {
        method: 'PUT',
        body: {
          year: selectedYear,
          month: selectedMonth,
          limitMinor: minor,
          currency: preferredCurrency,
        },
      });
      setData(updated);
      invalidateData();
      showToast(
        minor === 0 ? 'Overall monthly budget cleared.' : 'Overall monthly budget saved.',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save budget', 'error');
    } finally {
      setSavingOverall(false);
    }
  };

  const handleSaveCategory = async (categoryId: string) => {
    const raw = (catInputs[categoryId] ?? '').trim();
    const minor = raw === '' ? 0 : parseMajorToMinor(raw);
    if (minor === null || minor < 0) {
      showToast('Enter a valid non-negative category limit.', 'error');
      return;
    }

    setSavingCategoryId(categoryId);
    try {
      const updated = await apiRequest<BudgetSummaryResponse>('/api/budgets/category', {
        method: 'PUT',
        body: {
          year: selectedYear,
          month: selectedMonth,
          categoryId,
          limitMinor: minor,
          currency: preferredCurrency,
        },
      });
      setData(updated);
      invalidateData();
      showToast('Category budget updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update category limit', 'error');
    } finally {
      setSavingCategoryId(null);
    }
  };

  const handleCopyPrevious = async () => {
    setCopyingPrev(true);
    try {
      const updated = await apiRequest<BudgetSummaryResponse>('/api/budgets/copy-previous', {
        method: 'POST',
        body: { year: selectedYear, month: selectedMonth },
      });
      setData(updated);
      invalidateData();
      showToast('Copied previous month budgets successfully.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not copy previous month budgets', 'error');
    } finally {
      setCopyingPrev(false);
    }
  };

  const monthTitle = getMonthYearLabel(selectedYear, selectedMonth);
  const curr = data?.displayCurrency ?? preferredCurrency;

  const getStatusVisuals = (status: BudgetSummaryResponse['overallBudget']['status']) => {
    if (status === 'exceeded') {
      return {
        bar: 'bg-rose-600',
        badge: 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300',
        label: '100%+ Exceeded',
      };
    }
    if (status === 'warning_90') {
      return {
        bar: 'bg-orange-500',
        badge: 'bg-orange-100 text-orange-800 dark:bg-orange-950/70 dark:text-orange-300',
        label: '90%+ Critical',
      };
    }
    if (status === 'warning_75') {
      return {
        bar: 'bg-amber-500',
        badge: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
        label: '75%+ Warning',
      };
    }
    if (status === 'within') {
      return {
        bar: 'bg-emerald-600',
        badge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300',
        label: 'Within Budget',
      };
    }
    return {
      bar: 'bg-slate-300 dark:bg-slate-700',
      badge: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
      label: 'No Limit Set',
    };
  };

  if (loading && !data) {
    return <div className="py-12 text-center text-sm text-slate-500">Loading budgets...</div>;
  }

  if (!data) return null;

  const ov = data.overallBudget;
  const ovVisual = getStatusVisuals(ov.status);

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white sm:text-2xl">
            Smart Budget Management — {monthTitle}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Configure your overall monthly limit and category caps. Automatic alerts fire at 75%, 90%, and 100%.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <MonthYearPicker
            year={selectedYear}
            month={selectedMonth}
            onChange={setYearMonth}
            onPrev={prevMonth}
            onNext={nextMonth}
          />
          <button
            type="button"
            onClick={handleCopyPrevious}
            disabled={copyingPrev}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Copy className="h-3.5 w-3.5" />
            {copyingPrev ? 'Copying...' : 'Copy Prior Month'}
          </button>
        </div>
      </div>

      {/* Overall Monthly Budget Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="flex-1 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                <Wallet className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Overall Monthly Budget
                  </h3>
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${ovVisual.badge}`}>
                    {ovVisual.label}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Total spent across all categories in {monthTitle}:{' '}
                  <strong className="tabular-nums text-slate-800 dark:text-slate-200">
                    {formatCurrency(ov.spentMinor, curr)}
                  </strong>
                </p>
              </div>
            </div>

            {ov.convertedLimitMinor !== null && ov.convertedLimitMinor > 0 && (
              <>
                <div className="h-3.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${ovVisual.bar}`}
                    style={{ width: `${Math.min(100, ov.usagePct)}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                    Used: {ov.usagePct}% ({formatCurrency(ov.spentMinor, curr)} /{' '}
                    {formatCurrency(ov.convertedLimitMinor, curr)})
                  </span>
                  <span
                    className={`font-bold tabular-nums ${
                      (ov.remainingMinor ?? 0) < 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {(ov.remainingMinor ?? 0) >= 0
                      ? `${formatCurrency(ov.remainingMinor ?? 0, curr)} remaining`
                      : `Exceeded by ${formatCurrency(Math.abs(ov.remainingMinor ?? 0), curr)}`}
                  </span>
                </div>
              </>
            )}

            {ov.convertedLimitMinor !== null &&
              data.totalCategoryLimitsMinor > ov.convertedLimitMinor && (
                <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    Note: Combined category limits ({formatCurrency(data.totalCategoryLimitsMinor, curr)}) exceed your overall monthly budget.
                  </span>
                </div>
              )}
          </div>

          <form onSubmit={handleSaveOverall} className="flex w-full flex-col gap-2 sm:flex-row lg:w-auto">
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Monthly Limit ({curr})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={overallInput}
                onChange={(e) => setOverallInput(e.target.value)}
                placeholder="e.g. 40000"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-bold tabular-nums outline-hidden focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white sm:w-44"
              />
            </div>
            <button
              type="submit"
              disabled={savingOverall}
              className="mt-auto inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {savingOverall ? 'Saving...' : 'Save Limit'}
            </button>
          </form>
        </div>
      </div>

      {/* Category-wise Spending Limits */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Category-wise Spending Limits
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Leave empty or set 0 to remove a category cap. Categories exceeding limits are highlighted.
            </p>
          </div>
          <div className="text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">
            Allocated: {formatCurrency(data.totalCategoryLimitsMinor, curr)}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {data.categoryBudgets.map((cb) => {
            const vis = getStatusVisuals(cb.status);
            const isOver = cb.status === 'exceeded';
            return (
              <div
                key={cb.categoryId}
                className={`rounded-2xl border p-4 shadow-2xs transition ${
                  isOver
                    ? 'border-rose-300 bg-rose-50/50 dark:border-rose-900/80 dark:bg-rose-950/20'
                    : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: cb.categoryColor }}
                    />
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      {cb.categoryName}
                    </span>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${vis.badge}`}>
                    {vis.label}
                  </span>
                </div>

                <div className="mt-3 flex items-baseline justify-between text-xs">
                  <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                    Spent: {formatCurrency(cb.spentMinor, curr)}
                  </span>
                  <span className="tabular-nums text-slate-500 dark:text-slate-400">
                    {cb.convertedLimitMinor !== null
                      ? cb.remainingMinor !== null && cb.remainingMinor >= 0
                        ? `${formatCurrency(cb.remainingMinor, curr)} left (${cb.usagePct}%)`
                        : `Over by ${formatCurrency(Math.abs(cb.remainingMinor ?? 0), curr)} (${cb.usagePct}%)`
                      : 'No cap set'}
                  </span>
                </div>

                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${vis.bar}`}
                    style={{
                      width: `${cb.convertedLimitMinor ? Math.min(100, cb.usagePct) : 0}%`,
                    }}
                  />
                </div>

                {isOver && (
                  <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Category limit exceeded!
                  </div>
                )}
                {cb.status === 'within' && cb.convertedLimitMinor !== null && (
                  <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Spending healthy within limit
                  </div>
                )}

                <div className="mt-3 flex items-center gap-2">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={catInputs[cb.categoryId] ?? ''}
                    onChange={(e) =>
                      setCatInputs((prev) => ({ ...prev, [cb.categoryId]: e.target.value }))
                    }
                    placeholder={`Limit (${curr})`}
                    aria-label={`Limit for ${cb.categoryName}`}
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold tabular-nums outline-hidden focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={savingCategoryId === cb.categoryId}
                    onClick={() => handleSaveCategory(cb.categoryId)}
                    className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-700"
                  >
                    {savingCategoryId === cb.categoryId ? '...' : 'Set'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

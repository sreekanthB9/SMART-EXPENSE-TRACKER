import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Edit3,
  Plus,
  PlusCircle,
  Target,
  Trash2,
} from 'lucide-react';
import {
  SAVINGS_GOAL_TEMPLATES,
  type CurrencyCode,
  type SavingsGoalRecord,
} from '../../shared/types.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useFinance } from '../context/FinanceContext.tsx';
import { apiRequest } from '../utils/api.ts';
import {
  formatCurrency,
  formatShortDate,
  minorToInputString,
  parseMajorToMinor,
  todayIsoDate,
} from '../utils/currency.ts';
import { ConfirmDialog, EmptyState, Modal } from '../components/common/UI.tsx';

export const SavingsGoalsPage: React.FC = () => {
  const { authState } = useAuth();
  const { dataVersion, invalidateData, showToast } = useFinance();

  const preferredCurrency = authState?.preferences.preferredCurrency ?? 'INR';
  const [goals, setGoals] = useState<SavingsGoalRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'all' | 'active' | 'completed'>('all');

  // Create/Edit Goal Modal
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoalRecord | null>(null);
  const [title, setTitle] = useState('');
  const [categoryTag, setCategoryTag] = useState('Personal Savings');
  const [targetInput, setTargetInput] = useState('');
  const [savedInput, setSavedInput] = useState('0');
  const [currency, setCurrency] = useState<CurrencyCode>(preferredCurrency);
  const [targetDate, setTargetDate] = useState('');
  const [savingGoal, setSavingGoal] = useState(false);

  // Add Contribution Modal
  const [contribGoal, setContribGoal] = useState<SavingsGoalRecord | null>(null);
  const [contribAmount, setContribAmount] = useState('');
  const [contribCurrency, setContribCurrency] = useState<CurrencyCode>(preferredCurrency);
  const [contribDate, setContribDate] = useState(todayIsoDate());
  const [contribNote, setContribNote] = useState('');
  const [savingContrib, setSavingContrib] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<SavingsGoalRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<{ goals: SavingsGoalRecord[] }>('/api/goals')
      .then((res) => {
        if (active) setGoals(res.goals);
      })
      .catch((err) => {
        if (active) {
          showToast(err instanceof Error ? err.message : 'Failed to load goals', 'error');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [dataVersion, preferredCurrency, showToast]);

  const filteredGoals = useMemo(() => {
    if (tab === 'all') return goals;
    return goals.filter((g) => g.status === tab);
  }, [goals, tab]);

  const openCreateModal = (template?: { title: string; categoryTag: string }) => {
    setEditingGoal(null);
    setTitle(template?.title ?? '');
    setCategoryTag(template?.categoryTag ?? 'Personal Savings');
    setTargetInput('');
    setSavedInput('0');
    setCurrency(preferredCurrency);
    const defaultTarget = new Date();
    defaultTarget.setMonth(defaultTarget.getMonth() + 6);
    setTargetDate(defaultTarget.toISOString().slice(0, 10));
    setGoalModalOpen(true);
  };

  const openEditModal = (g: SavingsGoalRecord) => {
    setEditingGoal(g);
    setTitle(g.title);
    setCategoryTag(g.categoryTag);
    setTargetInput(minorToInputString(g.targetAmountMinor));
    setSavedInput(minorToInputString(g.savedAmountMinor));
    setCurrency(g.currency);
    setTargetDate(g.targetDate);
    setGoalModalOpen(true);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetMinor = parseMajorToMinor(targetInput);
    const savedMinor = parseMajorToMinor(savedInput || '0');
    if (targetMinor === null || targetMinor <= 0) {
      showToast('Target amount must be greater than zero.', 'error');
      return;
    }
    if (savedMinor === null || savedMinor < 0) {
      showToast('Already saved amount cannot be negative.', 'error');
      return;
    }

    setSavingGoal(true);
    try {
      if (editingGoal) {
        await apiRequest(`/api/goals/${editingGoal.id}`, {
          method: 'PUT',
          body: {
            title: title.trim(),
            categoryTag: categoryTag.trim(),
            targetAmountMinor: targetMinor,
            targetDate,
          },
        });
        showToast('Savings goal updated.', 'success');
      } else {
        await apiRequest('/api/goals', {
          method: 'POST',
          body: {
            title: title.trim(),
            categoryTag: categoryTag.trim(),
            targetAmountMinor: targetMinor,
            savedAmountMinor: savedMinor,
            currency,
            targetDate,
          },
        });
        showToast('Savings goal created!', 'success');
      }
      setGoalModalOpen(false);
      invalidateData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save goal', 'error');
    } finally {
      setSavingGoal(false);
    }
  };

  const handleAddContribution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contribGoal) return;
    const minor = parseMajorToMinor(contribAmount);
    if (minor === null || minor === 0) {
      showToast('Enter a non-zero contribution amount.', 'error');
      return;
    }

    setSavingContrib(true);
    try {
      await apiRequest(`/api/goals/${contribGoal.id}/contributions`, {
        method: 'POST',
        body: {
          amountMinor: minor,
          currency: contribCurrency,
          contributionDate: contribDate,
          note: contribNote.trim(),
        },
      });
      showToast('Savings contribution recorded!', 'success');
      setContribGoal(null);
      setContribAmount('');
      setContribNote('');
      invalidateData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update savings', 'error');
    } finally {
      setSavingContrib(false);
    }
  };

  const handleDeleteGoal = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/goals/${deleteTarget.id}`, { method: 'DELETE' });
      showToast('Savings goal removed.', 'info');
      setDeleteTarget(null);
      invalidateData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete goal', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const activeCount = goals.filter((g) => g.status === 'active').length;
  const completedCount = goals.filter((g) => g.status === 'completed').length;

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white sm:text-2xl">
            Savings Goals
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Set targets for your laptop, emergency fund, tuition, or travel and record contributions over time.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openCreateModal()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700"
        >
          <Plus className="h-4 w-4" />
          New Savings Goal
        </button>
      </div>

      {/* Quick Templates */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          Quick start templates:
        </span>
        {SAVINGS_GOAL_TEMPLATES.map((tpl) => (
          <button
            key={tpl.title}
            type="button"
            onClick={() => openCreateModal(tpl)}
            className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 transition hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-emerald-500"
          >
            + {tpl.title}
          </button>
        ))}
      </div>

      {/* Status Filter Tabs */}
      <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
        {[
          { id: 'all' as const, label: `All (${goals.length})` },
          { id: 'active' as const, label: `Active (${activeCount})` },
          { id: 'completed' as const, label: `Completed (${completedCount})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === t.id
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-10 text-center text-sm text-slate-500">Loading savings goals...</div>
      ) : filteredGoals.length === 0 ? (
        <EmptyState
          icon={<Target className="h-5 w-5" />}
          title="No savings goals in this view"
          description="Create a savings goal to track progress, remaining amount, and monthly contribution pace."
          action={
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              + Create Savings Goal
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {filteredGoals.map((g) => {
            const done = g.status === 'completed';
            return (
              <div
                key={g.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {g.categoryTag}
                      </span>
                      <h3 className="mt-2 text-lg font-extrabold text-slate-900 dark:text-white">
                        {g.title}
                      </h3>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        done
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                          : 'bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300'
                      }`}
                    >
                      {done && <CheckCircle2 className="h-3 w-3" />}
                      {done ? 'Completed' : 'Active'}
                    </span>
                  </div>

                  <div className="mt-4 flex items-baseline justify-between">
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Saved so far</div>
                      <div className="text-xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(g.convertedSavedMinor, g.displayCurrency)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-slate-500 dark:text-slate-400">Target</div>
                      <div className="text-base font-bold tabular-nums text-slate-900 dark:text-white">
                        {formatCurrency(g.convertedTargetMinor, g.displayCurrency)}
                      </div>
                    </div>
                  </div>

                  {g.isConverted && (
                    <div className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                      Original goal currency: {g.currency} (Target {formatCurrency(g.targetAmountMinor, g.currency)})
                    </div>
                  )}

                  <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        done ? 'bg-emerald-500' : 'bg-blue-600'
                      }`}
                      style={{ width: `${g.progressPct}%` }}
                    />
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {g.progressPct}% complete
                    </span>
                    <span className="tabular-nums">
                      Remaining: {formatCurrency(g.remainingMinor, g.displayCurrency)}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/60">
                    <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                      <Calendar className="h-3.5 w-3.5" />
                      Target: {formatShortDate(g.targetDate)}
                    </span>
                    {!done && g.estimatedMonthlyRequiredMinor !== null && (
                      <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                        ~{formatCurrency(g.estimatedMonthlyRequiredMinor, g.displayCurrency)}/mo needed
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setContribGoal(g);
                      setContribCurrency(preferredCurrency);
                      setContribDate(todayIsoDate());
                      setContribAmount('');
                      setContribNote('');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
                  >
                    <PlusCircle className="h-3.5 w-3.5" />
                    Update Savings
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(g)}
                      aria-label={`Edit ${g.title}`}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-emerald-600 dark:hover:bg-slate-800"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(g)}
                      aria-label={`Delete ${g.title}`}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Goal Modal */}
      <Modal
        open={goalModalOpen}
        onClose={() => setGoalModalOpen(false)}
        title={editingGoal ? 'Edit Savings Goal' : 'Create Savings Goal'}
        subtitle="Define your target amount, initial saved balance, and completion date."
      >
        <form onSubmit={handleSaveGoal} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              Goal Title *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Buy a Laptop, Emergency Fund"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-hidden focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Category Tag
              </label>
              <input
                type="text"
                required
                value={categoryTag}
                onChange={(e) => setCategoryTag(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-hidden focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Target Completion Date *
              </label>
              <input
                type="date"
                required
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-hidden focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Target Amount *
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={targetInput}
                onChange={(e) => setTargetInput(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-bold tabular-nums outline-hidden focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Currency
              </label>
              <select
                disabled={Boolean(editingGoal)}
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
              </select>
            </div>
          </div>

          {!editingGoal && (
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Amount Already Saved
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={savedInput}
                onChange={(e) => setSavedInput(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold tabular-nums outline-hidden focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setGoalModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingGoal}
              className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {savingGoal ? 'Saving...' : editingGoal ? 'Update Goal' : 'Create Goal'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Contribution & History Modal */}
      <Modal
        open={Boolean(contribGoal)}
        onClose={() => setContribGoal(null)}
        title={contribGoal ? `Update Savings — ${contribGoal.title}` : ''}
        subtitle="Add a savings deposit (or negative withdrawal adjustment) and view history."
      >
        {contribGoal && (
          <div className="space-y-5">
            <form onSubmit={handleAddContribution} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                    Contribution Amount *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={contribAmount}
                    onChange={(e) => setContribAmount(e.target.value)}
                    placeholder="e.g. 5000 (or -1000)"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-bold tabular-nums outline-hidden focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                    Currency
                  </label>
                  <select
                    value={contribCurrency}
                    onChange={(e) => setContribCurrency(e.target.value as CurrencyCode)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="INR">INR (₹)</option>
                    <option value="USD">USD ($)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={contribDate}
                    onChange={(e) => setContribDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                    Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={contribNote}
                    onChange={(e) => setContribNote(e.target.value)}
                    placeholder="Monthly transfer..."
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={savingContrib}
                className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {savingContrib ? 'Recording...' : 'Record Contribution'}
              </button>
            </form>

            <div>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                Recent Contributions ({contribGoal.contributions.length})
              </h4>
              {contribGoal.contributions.length === 0 ? (
                <p className="text-xs text-slate-500">No contributions logged yet.</p>
              ) : (
                <div className="max-h-44 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {contribGoal.contributions.map((c) => (
                    <div key={c.id} className="flex items-center justify-between px-3 py-2 text-xs">
                      <div>
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {c.note || 'Savings deposit'}
                        </div>
                        <div className="text-slate-500">{formatShortDate(c.contributionDate)}</div>
                      </div>
                      <span
                        className={`font-bold tabular-nums ${
                          c.amountMinor >= 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {c.amountMinor >= 0 ? '+' : ''}
                        {formatCurrency(c.amountMinor, c.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteGoal}
        title="Delete Savings Goal"
        message={`Delete "${deleteTarget?.title ?? ''}" and its contribution history permanently?`}
        busy={deleting}
      />
    </div>
  );
};

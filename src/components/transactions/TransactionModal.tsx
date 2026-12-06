import React, { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { PAYMENT_METHODS, type CategoryRecord, type CurrencyCode } from '../../../shared/types.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useFinance } from '../../context/FinanceContext.tsx';
import { apiRequest } from '../../utils/api.ts';
import { minorToInputString, parseMajorToMinor, todayIsoDate } from '../../utils/currency.ts';
import { Modal } from '../common/UI.tsx';

export const TransactionModal: React.FC = () => {
  const { authState } = useAuth();
  const {
    txModal,
    closeTransactionModal,
    categories,
    refreshCategories,
    invalidateData,
    showToast,
  } = useFinance();

  const preferredCurrency = authState?.preferences.preferredCurrency ?? 'INR';
  const editing = txModal.editingTransaction;

  const [type, setType] = useState<'income' | 'expense'>('expense');
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>(preferredCurrency);
  const [transactionDate, setTransactionDate] = useState(todayIsoDate());
  const [paymentMethod, setPaymentMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');

  // Quick custom category creator
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCatName, setNewCatName] = useState('');

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.type === type),
    [categories, type]
  );

  useEffect(() => {
    if (!txModal.isOpen) return;
    setError('');
    setAddingCategory(false);
    setNewCatName('');
    setIdempotencyKey(`tx-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);

    if (editing) {
      const nextType = editing.type === 'income' ? 'income' : 'expense';
      setType(nextType);
      setTitle(editing.title);
      setCategoryId(editing.categoryId ?? '');
      setAmountInput(minorToInputString(editing.amountMinor));
      setCurrency(editing.currency);
      setTransactionDate(editing.transactionDate);
      setPaymentMethod(editing.paymentMethod);
      setDescription(editing.description);
    } else {
      setType(txModal.defaultType);
      setTitle('');
      setAmountInput('');
      setCurrency(preferredCurrency);
      setTransactionDate(todayIsoDate());
      setPaymentMethod(txModal.defaultType === 'income' ? 'Bank Transfer' : 'UPI');
      setDescription('');
    }
  }, [txModal.isOpen, txModal.defaultType, editing, preferredCurrency]);

  useEffect(() => {
    if (!txModal.isOpen) return;
    const match = filteredCategories.find((c) => c.id === categoryId);
    if (!match) {
      setCategoryId(filteredCategories[0]?.id ?? '');
    }
  }, [txModal.isOpen, filteredCategories, categoryId]);

  const handleAddCustomCategory = async () => {
    const trimmed = newCatName.trim();
    if (trimmed.length < 2) return;
    try {
      const res = await apiRequest<{ category: CategoryRecord }>('/api/transactions/categories', {
        method: 'POST',
        body: {
          type,
          name: trimmed,
          color: type === 'income' ? '#10b981' : '#6366f1',
        },
      });
      await refreshCategories();
      setCategoryId(res.category.id);
      setNewCatName('');
      setAddingCategory(false);
      showToast(`Category "${res.category.name}" created`, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create category');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    const minor = parseMajorToMinor(amountInput);
    if (minor === null || minor <= 0) {
      setError('Please enter a valid positive amount (up to 2 decimal places).');
      return;
    }
    if (!title.trim()) {
      setError('Please enter a transaction title or merchant name.');
      return;
    }
    if (!categoryId) {
      setError('Please select a category.');
      return;
    }

    setSubmitting(true);
    try {
      if (editing) {
        await apiRequest(`/api/transactions/${editing.id}`, {
          method: 'PUT',
          body: {
            type,
            title: title.trim(),
            categoryId,
            amountMinor: minor,
            currency,
            transactionDate,
            paymentMethod,
            description: description.trim(),
          },
        });
        showToast('Transaction updated successfully.', 'success');
      } else {
        await apiRequest('/api/transactions', {
          method: 'POST',
          body: {
            type,
            title: title.trim(),
            categoryId,
            amountMinor: minor,
            currency,
            transactionDate,
            paymentMethod,
            description: description.trim(),
            idempotencyKey,
          },
        });
        showToast(
          `${type === 'income' ? 'Income' : 'Expense'} recorded successfully.`,
          'success'
        );
      }
      invalidateData();
      closeTransactionModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save transaction');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={txModal.isOpen}
      onClose={closeTransactionModal}
      title={editing ? 'Edit Transaction' : `Record ${type === 'income' ? 'Income' : 'Expense'}`}
      subtitle="Stored with exact original currency and precision."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          {(['expense', 'income'] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setType(option)}
              className={`rounded-lg py-2 text-sm font-semibold transition ${
                type === option
                  ? option === 'income'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-rose-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {option === 'income' ? 'Income (+)' : 'Expense (-)'}
            </button>
          ))}
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/60 dark:text-rose-200">
            {error}
          </div>
        )}

        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
            {type === 'income' ? 'Income Source / Name' : 'Expense Name / Merchant'} *
          </label>
          <input
            type="text"
            required
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              type === 'income' ? 'e.g. Monthly Salary, Freelance Invoice' : 'e.g. Grocery Store, Electricity Bill'
            }
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-hidden transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              Amount *
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold tabular-nums text-slate-900 outline-hidden transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              Currency
            </label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 outline-hidden transition focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="INR">INR (₹)</option>
              <option value="USD">USD ($)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Category *
              </label>
              <button
                type="button"
                onClick={() => setAddingCategory((v) => !v)}
                className="inline-flex items-center gap-0.5 text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
              >
                <Plus className="h-3 w-3" /> Custom
              </button>
            </div>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-hidden transition focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {filteredCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              Date *
            </label>
            <input
              type="date"
              required
              value={transactionDate}
              onChange={(e) => setTransactionDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-hidden transition focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
        </div>

        {addingCategory && (
          <div className="flex gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-800/70">
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder={`New ${type} category name`}
              className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={handleAddCustomCategory}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Add
            </button>
          </div>
        )}

        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
            Payment Method *
          </label>
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-hidden transition focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            {PAYMENT_METHODS.map((pm) => (
              <option key={pm} value={pm}>
                {pm}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
            Notes / Description (Optional)
          </label>
          <textarea
            rows={2}
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Add extra context, receipt reference, or memo..."
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 outline-hidden transition focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={closeTransactionModal}
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
          >
            {submitting
              ? 'Saving...'
              : editing
                ? 'Save Changes'
                : `Add ${type === 'income' ? 'Income' : 'Expense'}`}
          </button>
        </div>
      </form>
    </Modal>
  );
};

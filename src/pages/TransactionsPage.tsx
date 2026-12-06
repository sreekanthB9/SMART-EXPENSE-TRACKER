import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  History,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  PAYMENT_METHODS,
  type CurrencyCode,
  type TransactionRecord,
} from '../../shared/types.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useFinance } from '../context/FinanceContext.tsx';
import { apiRequest } from '../utils/api.ts';
import { exportTransactionsToCsv } from '../utils/csv.ts';
import { formatCurrency, formatShortDate } from '../utils/currency.ts';
import { AmountDisplay, ConfirmDialog, EmptyState } from '../components/common/UI.tsx';

interface PaginatedTransactionsResponse {
  items: TransactionRecord[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  totalAmountMinor: number;
  displayCurrency: CurrencyCode;
}

export const TransactionsPage: React.FC = () => {
  const { authState } = useAuth();
  const {
    categories,
    dataVersion,
    invalidateData,
    openAddTransaction,
    openEditTransaction,
    showToast,
  } = useFinance();

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [categoryId, setCategoryId] = useState('all');
  const [paymentMethod, setPaymentMethod] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sort, setSort] = useState<'newest' | 'oldest' | 'amount_desc' | 'amount_asc'>('newest');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const [data, setData] = useState<PaginatedTransactionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exportingCsv, setExportingCsv] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<TransactionRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const availableCategories = useMemo(() => {
    if (typeFilter === 'all') return categories;
    return categories.filter((c) => c.type === typeFilter);
  }, [categories, typeFilter]);

  const buildQueryParams = (overrideAll = false) => {
    const params = new URLSearchParams({
      type: typeFilter,
      sort,
      page: String(page),
      pageSize: String(pageSize),
    });
    if (overrideAll) params.set('all', 'true');
    if (search.trim()) params.set('search', search.trim());
    if (categoryId !== 'all') params.set('categoryId', categoryId);
    if (paymentMethod !== 'all') params.set('paymentMethod', paymentMethod);
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    return params;
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = buildQueryParams(false);
    apiRequest<PaginatedTransactionsResponse>(`/api/transactions?${params.toString()}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) {
          showToast(err instanceof Error ? err.message : 'Unable to fetch transactions', 'error');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    search,
    typeFilter,
    categoryId,
    paymentMethod,
    startDate,
    endDate,
    sort,
    page,
    pageSize,
    dataVersion,
    authState?.preferences.preferredCurrency,
  ]);

  const handleExportCsv = async () => {
    setExportingCsv(true);
    try {
      const params = buildQueryParams(true);
      const res = await apiRequest<PaginatedTransactionsResponse>(
        `/api/transactions?${params.toString()}`
      );
      if (res.items.length === 0) {
        showToast('No transactions match current filters to export.', 'info');
        return;
      }
      exportTransactionsToCsv(
        res.items,
        `smartspend-transactions-${new Date().toISOString().slice(0, 10)}.csv`
      );
      showToast(`Exported ${res.items.length} transaction(s) to CSV.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'CSV export failed', 'error');
    } finally {
      setExportingCsv(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/transactions/${deleteTarget.id}`, { method: 'DELETE' });
      showToast('Transaction deleted.', 'info');
      setDeleteTarget(null);
      invalidateData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const displayCurrency =
    data?.displayCurrency ?? authState?.preferences.preferredCurrency ?? 'INR';

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white sm:text-2xl">
            Transaction History
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Search, filter, paginate, edit, delete, or export your complete ledger as CSV.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exportingCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-4 w-4" />
            {exportingCsv ? 'Exporting...' : 'Export CSV'}
          </button>
          <button
            type="button"
            onClick={() => openAddTransaction('expense')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            New Transaction
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by transaction name, category, or note..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm outline-hidden focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as 'all' | 'income' | 'expense');
              setCategoryId('all');
              setPage(1);
            }}
            aria-label="Filter by transaction type"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            <option value="all">All Types</option>
            <option value="income">Income Only</option>
            <option value="expense">Expenses Only</option>
          </select>

          <select
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by category"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            <option value="all">All Categories</option>
            {availableCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.type})
              </option>
            ))}
          </select>

          <select
            value={paymentMethod}
            onChange={(e) => {
              setPaymentMethod(e.target.value);
              setPage(1);
            }}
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
            onChange={(e) => {
              setSort(e.target.value as any);
              setPage(1);
            }}
            aria-label="Sort transactions"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="amount_desc">Amount: High to Low</option>
            <option value="amount_asc">Amount: Low to High</option>
          </select>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-slate-500 dark:text-slate-400">Date range:</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPage(1);
              }}
              aria-label="From date"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <span className="text-slate-400">to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPage(1);
              }}
              aria-label="To date"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            {(search ||
              typeFilter !== 'all' ||
              categoryId !== 'all' ||
              paymentMethod !== 'all' ||
              startDate ||
              endDate) && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setTypeFilter('all');
                  setCategoryId('all');
                  setPaymentMethod('all');
                  setStartDate('');
                  setEndDate('');
                  setPage(1);
                }}
                className="font-semibold text-rose-600 hover:underline dark:text-rose-400"
              >
                Clear All
              </button>
            )}
          </div>

          {data && (
            <div className="text-slate-600 dark:text-slate-300">
              Matching records: <strong>{data.total}</strong> • Filtered volume:{' '}
              <strong className="tabular-nums">
                {formatCurrency(data.totalAmountMinor, displayCurrency)}
              </strong>
            </div>
          )}
        </div>
      </div>

      {/* Table + Pagination */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        {loading && !data ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading transactions...</div>
        ) : !data || data.items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<History className="h-5 w-5" />}
              title="No transactions found"
              description="Try clearing your search filters or record your first income or expense entry."
              action={
                <button
                  type="button"
                  onClick={() => openAddTransaction('expense')}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  + Add Transaction
                </button>
              }
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Transaction Name</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Method</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.items.map((tx) => {
                    const isInc = tx.type === 'income';
                    return (
                      <tr key={tx.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-slate-600 dark:text-slate-300">
                          {formatShortDate(tx.transactionDate)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {tx.title}
                          </div>
                          {tx.description && (
                            <div className="mt-0.5 max-w-xs truncate text-xs text-slate-500 dark:text-slate-400">
                              {tx.description}
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                              isInc
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                                : 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                            }`}
                          >
                            {tx.type}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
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
                              isInc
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
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="flex flex-col items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400 sm:flex-row">
              <div className="flex items-center gap-2">
                <span>Rows per page:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {[10, 15, 25, 50].map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
                <span>
                  Page <strong>{data.page}</strong> of <strong>{data.totalPages}</strong>
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={data.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold disabled:opacity-40 dark:border-slate-700"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Prev
                </button>
                <button
                  type="button"
                  disabled={data.page >= data.totalPages}
                  onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold disabled:opacity-40 dark:border-slate-700"
                >
                  Next <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Transaction"
        message={`Delete "${deleteTarget?.title ?? ''}" permanently?`}
        busy={deleting}
      />
    </div>
  );
};

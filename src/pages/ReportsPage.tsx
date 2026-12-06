import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useFinance } from '../context/FinanceContext.tsx';
import { apiRequest } from '../utils/api.ts';
import { exportTransactionsToCsv } from '../utils/csv.ts';
import { formatCurrency, formatShortDate, getMonthYearLabel } from '../utils/currency.ts';
import {
  generateFinancialPdf,
  REPORT_OPTIONS,
  type ReportPayload,
  type ReportType,
} from '../utils/pdfReport.ts';
import { MonthYearPicker } from '../components/common/UI.tsx';

export const ReportsPage: React.FC = () => {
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

  const [reportType, setReportType] = useState<ReportType>('monthly');
  const [payload, setPayload] = useState<ReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<ReportPayload>(
      `/api/analytics/report-data?reportType=${reportType}&year=${selectedYear}&month=${selectedMonth}`
    )
      .then((res) => {
        if (active) setPayload(res);
      })
      .catch((err) => {
        if (active) {
          showToast(err instanceof Error ? err.message : 'Unable to prepare report data', 'error');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reportType, selectedYear, selectedMonth, dataVersion, authState?.preferences.preferredCurrency, showToast]);

  const handleDownloadPdf = async () => {
    if (!payload) return;
    setDownloadingPdf(true);
    try {
      await generateFinancialPdf(payload);
      showToast('PDF financial report downloaded!', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to generate PDF', 'error');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleExportCsv = () => {
    if (!payload || payload.transactions.length === 0) {
      showToast('No transactions in this report scope to export.', 'info');
      return;
    }
    exportTransactionsToCsv(
      payload.transactions,
      `SmartSpend-${reportType}-${selectedYear}-${String(selectedMonth).padStart(2, '0')}.csv`
    );
    showToast('CSV exported successfully.', 'success');
  };

  const activeOption = REPORT_OPTIONS.find((o) => o.id === reportType)!;
  const curr = payload?.displayCurrency ?? authState?.preferences.preferredCurrency ?? 'INR';
  const isYearlyScope = activeOption.scope === 'year';

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white sm:text-2xl">
            PDF Financial Report Generator
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Generate print-ready, multi-page PDF reports with SmartSpend branding, charts, breakdowns, and page numbers.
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
            onClick={handleExportCsv}
            disabled={!payload || loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={!payload || loading || downloadingPdf}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
          >
            <Download className="h-4 w-4" />
            {downloadingPdf ? 'Generating PDF...' : 'Download PDF'}
          </button>
        </div>
      </div>

      {/* 7 Report Type Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {REPORT_OPTIONS.map((opt) => {
          const selected = opt.id === reportType;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setReportType(opt.id)}
              className={`flex flex-col justify-between rounded-2xl border p-4 text-left transition ${
                selected
                  ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/20 dark:border-emerald-500 dark:bg-emerald-950/40'
                  : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <FileText
                    className={`h-4 w-4 ${
                      selected ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                    }`}
                  />
                  {selected && <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />}
                </div>
                <div className="mt-2.5 text-sm font-bold text-slate-900 dark:text-white">
                  {opt.label}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {opt.description}
                </p>
              </div>
              <div className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                Scope: {opt.scope === 'year' ? `Year ${selectedYear}` : getMonthYearLabel(selectedYear, selectedMonth)}
              </div>
            </button>
          );
        })}
      </div>

      {/* Live On-Screen Report Preview */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-2 bg-emerald-600 px-6 py-5 text-white sm:flex-row sm:items-center">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-emerald-100">
              SmartSpend Live Document Preview
            </div>
            <h3 className="mt-0.5 text-xl font-extrabold">{activeOption.label}</h3>
            <p className="text-xs text-emerald-100">
              {payload?.user.name} ({payload?.user.email}) •{' '}
              {isYearlyScope
                ? `Full Year ${selectedYear}`
                : getMonthYearLabel(selectedYear, selectedMonth)}{' '}
              • Currency: {curr}
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={!payload || loading || downloadingPdf}
            className="inline-flex items-center gap-2 self-start rounded-xl bg-white px-4 py-2 text-xs font-bold text-emerald-700 shadow-xs transition hover:bg-emerald-50 disabled:opacity-60 sm:self-auto"
          >
            <Download className="h-4 w-4" />
            {downloadingPdf ? 'Generating...' : 'Download PDF'}
          </button>
        </div>

        {loading || !payload ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Preparing financial report figures...
          </div>
        ) : (
          <div className="space-y-6 p-6">
            {/* Summary Totals */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  label: 'Total Income',
                  val: isYearlyScope
                    ? payload.yearlySummary.totalIncomeMinor
                    : payload.dashboard.totalIncomeMinor,
                  color: 'text-emerald-600 dark:text-emerald-400',
                },
                {
                  label: 'Total Expenses',
                  val: isYearlyScope
                    ? payload.yearlySummary.totalExpensesMinor
                    : payload.dashboard.totalExpensesMinor,
                  color: 'text-rose-600 dark:text-rose-400',
                },
                {
                  label: 'Total Savings',
                  val: isYearlyScope
                    ? payload.yearlySummary.totalSavingsMinor
                    : payload.dashboard.totalSavingsMinor,
                  color: 'text-blue-600 dark:text-blue-400',
                },
                {
                  label: 'Available Balance',
                  val: payload.dashboard.availableBalanceMinor,
                  color: 'text-slate-900 dark:text-white',
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/60"
                >
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {item.label}
                  </div>
                  <div className={`mt-1 text-lg font-extrabold tabular-nums ${item.color}`}>
                    {formatCurrency(item.val, curr)}
                  </div>
                </div>
              ))}
            </div>

            {/* Category Breakdown Preview */}
            {payload.scopedCategoryBreakdown.length > 0 && reportType !== 'income' && (
              <div>
                <h4 className="mb-2 text-sm font-bold text-slate-900 dark:text-white">
                  Category-wise Expense Breakdown
                </h4>
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 font-semibold uppercase text-slate-500 dark:bg-slate-800">
                      <tr>
                        <th className="px-4 py-2.5">Category</th>
                        <th className="px-4 py-2.5 text-right">Entries</th>
                        <th className="px-4 py-2.5 text-right">Total</th>
                        <th className="px-4 py-2.5 text-right">Share</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {payload.scopedCategoryBreakdown.map((c) => (
                        <tr key={c.categoryName}>
                          <td className="px-4 py-2 font-semibold text-slate-800 dark:text-slate-200">
                            {c.categoryName}
                          </td>
                          <td className="px-4 py-2 text-right">{c.transactionCount}</td>
                          <td className="px-4 py-2 text-right font-bold tabular-nums">
                            {formatCurrency(c.amountMinor, curr)}
                          </td>
                          <td className="px-4 py-2 text-right tabular-nums">{c.percentage}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Transactions Preview */}
            {reportType !== 'category' && (
              <div>
                <h4 className="mb-2 text-sm font-bold text-slate-900 dark:text-white">
                  Transactions Included ({payload.transactions.length})
                </h4>
                {payload.transactions.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No transactions recorded for this reporting period.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 font-semibold uppercase text-slate-500 dark:bg-slate-800">
                        <tr>
                          <th className="px-4 py-2.5">Date</th>
                          <th className="px-4 py-2.5">Title</th>
                          <th className="px-4 py-2.5">Type</th>
                          <th className="px-4 py-2.5">Category</th>
                          <th className="px-4 py-2.5 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {payload.transactions.slice(0, 12).map((tx) => (
                          <tr key={tx.id}>
                            <td className="px-4 py-2">{formatShortDate(tx.transactionDate)}</td>
                            <td className="px-4 py-2 font-semibold">{tx.title}</td>
                            <td className="px-4 py-2 uppercase">{tx.type}</td>
                            <td className="px-4 py-2">{tx.categoryName}</td>
                            <td className="px-4 py-2 text-right font-bold tabular-nums">
                              {formatCurrency(tx.convertedAmountMinor, curr)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {payload.transactions.length > 12 && (
                      <div className="bg-slate-50 px-4 py-2 text-center text-[11px] text-slate-500 dark:bg-slate-800/50">
                        + {payload.transactions.length - 12} more rows included in the downloaded multi-page PDF.
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Conclusions Preview */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/50">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                <Sparkles className="h-4 w-4 text-amber-500" />
                Financial Summary &amp; Conclusions (Included in PDF)
              </div>
              <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                {payload.insights.map((ins) => (
                  <li key={ins.id}>
                    <strong>{ins.title}:</strong> {ins.message}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

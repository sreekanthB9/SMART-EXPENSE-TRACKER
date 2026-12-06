import React, { useEffect } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  X,
} from 'lucide-react';
import type { CurrencyCode } from '../../../shared/types.ts';
import { formatCurrency } from '../../utils/currency.ts';
import { useFinance } from '../../context/FinanceContext.tsx';

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg';
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, size = 'md', children }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const widthClass =
    size === 'sm' ? 'max-w-md' : size === 'lg' ? 'max-w-2xl' : 'max-w-lg';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className={`w-full ${widthClass} max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 animate-fade-up`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">{title}</h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
  title: string;
  message: string;
  confirmLabel?: string;
  busy?: boolean;
}> = ({ open, onClose, onConfirm, title, message, confirmLabel = 'Delete', busy = false }) => {
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm">
      <p className="text-sm text-slate-600 dark:text-slate-300">{message}</p>
      <div className="mt-6 flex justify-end gap-3">
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60"
        >
          {busy ? 'Working...' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
};

export const AmountDisplay: React.FC<{
  displayAmountMinor: number;
  displayCurrency: CurrencyCode;
  originalAmountMinor?: number;
  originalCurrency?: CurrencyCode;
  isConverted?: boolean;
  fxRateUsed?: number;
  className?: string;
  showConversionNote?: boolean;
}> = ({
  displayAmountMinor,
  displayCurrency,
  originalAmountMinor,
  originalCurrency,
  isConverted,
  fxRateUsed,
  className = '',
  showConversionNote = true,
}) => {
  return (
    <div className="inline-flex flex-col">
      <span className={`tabular-nums ${className}`}>
        {formatCurrency(displayAmountMinor, displayCurrency)}
      </span>
      {isConverted &&
        showConversionNote &&
        originalAmountMinor !== undefined &&
        originalCurrency && (
          <span
            className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400"
            title={
              fxRateUsed
                ? `Original amount preserved; converted at 1 ${originalCurrency} = ${fxRateUsed} ${displayCurrency}`
                : 'Converted from original transaction currency'
            }
          >
            Orig: {formatCurrency(originalAmountMinor, originalCurrency)} (FX)
          </span>
        )}
    </div>
  );
};

const MONTH_OPTIONS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const MonthYearPicker: React.FC<{
  year: number;
  month: number;
  onChange: (year: number, month: number) => void;
  onPrev: () => void;
  onNext: () => void;
}> = ({ year, month, onChange, onPrev, onNext }) => {
  const currentYear = new Date().getFullYear();
  const years: number[] = [];
  for (let y = currentYear - 5; y <= currentYear + 2; y++) years.push(y);

  return (
    <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <button
        type="button"
        onClick={onPrev}
        aria-label="Previous month"
        className="rounded-lg p-1.5 text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <select
        aria-label="Select month"
        value={month}
        onChange={(e) => onChange(year, Number(e.target.value))}
        className="rounded-lg bg-transparent px-2 py-1 text-sm font-semibold text-slate-800 outline-hidden dark:text-slate-100"
      >
        {MONTH_OPTIONS.map((name, idx) => (
          <option key={name} value={idx + 1} className="bg-white dark:bg-slate-900">
            {name}
          </option>
        ))}
      </select>
      <select
        aria-label="Select year"
        value={year}
        onChange={(e) => onChange(Number(e.target.value), month)}
        className="rounded-lg bg-transparent px-2 py-1 text-sm font-semibold text-slate-800 outline-hidden dark:text-slate-100"
      >
        {years.map((y) => (
          <option key={y} value={y} className="bg-white dark:bg-slate-900">
            {y}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={onNext}
        aria-label="Next month"
        className="rounded-lg p-1.5 text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
};

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/60 px-6 py-12 text-center dark:border-slate-700 dark:bg-slate-900/50">
    <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300">
      {icon}
    </div>
    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{title}</h3>
    <p className="mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">{description}</p>
    {action && <div className="mt-5">{action}</div>}
  </div>
);

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useFinance();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed right-4 bottom-4 z-50 flex max-w-sm flex-col gap-2">
      {toasts.map((toast) => {
        const colors =
          toast.variant === 'error'
            ? 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/90 dark:text-rose-100'
            : toast.variant === 'info'
              ? 'border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/90 dark:text-blue-100'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/90 dark:text-emerald-100';
        const Icon =
          toast.variant === 'error'
            ? AlertCircle
            : toast.variant === 'info'
              ? Info
              : CheckCircle2;

        return (
          <div
            key={toast.id}
            className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium shadow-lg animate-fade-up ${colors}`}
          >
            <Icon className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">{toast.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="opacity-70 transition hover:opacity-100"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

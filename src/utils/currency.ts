import type { CurrencyCode } from '../../shared/types.ts';

export function getCurrencySymbol(currency: CurrencyCode): string {
  return currency === 'INR' ? '₹' : '$';
}

export function getCurrencyLabel(currency: CurrencyCode): string {
  return currency === 'INR' ? 'Indian Rupee (INR ₹)' : 'US Dollar (USD $)';
}

export function formatCurrency(
  amountMinor: number,
  currency: CurrencyCode,
  options?: { compact?: boolean; decimals?: number }
): string {
  const major = amountMinor / 100;
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  if (options?.compact) {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(major);
  }
  const decimals = options?.decimals ?? 2;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(major);
}

/**
 * Parses a decimal string or number into exact integer minor units (paise/cents)
 * without floating-point drift.
 */
export function parseMajorToMinor(raw: string | number): number | null {
  const str = String(raw).trim().replace(/,/g, '');
  if (!/^-?\d+(\.\d{1,2})?$/.test(str)) {
    return null;
  }
  const negative = str.startsWith('-');
  const unsigned = negative ? str.slice(1) : str;
  const [whole, frac = ''] = unsigned.split('.');
  const minor = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(minor)) return null;
  return negative ? -minor : minor;
}

export function minorToInputString(amountMinor: number): string {
  const negative = amountMinor < 0;
  const abs = Math.abs(amountMinor);
  const whole = Math.floor(abs / 100);
  const cents = abs % 100;
  const prefix = negative ? '-' : '';
  return cents === 0 ? `${prefix}${whole}` : `${prefix}${whole}.${String(cents).padStart(2, '0')}`;
}

export function formatShortDate(isoDate: string): string {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function getMonthYearLabel(year: number, month: number): string {
  const dt = new Date(Date.UTC(year, month - 1, 1));
  return dt.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function todayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

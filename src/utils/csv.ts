import type { TransactionRecord } from '../../shared/types.ts';
import { minorToInputString } from './currency.ts';

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportTransactionsToCsv(
  transactions: TransactionRecord[],
  filename = 'smartspend-transactions.csv'
): void {
  const headers = [
    'Date',
    'Transaction Name',
    'Type',
    'Category',
    'Original Amount',
    'Original Currency',
    'Display Amount',
    'Display Currency',
    'FX Rate Applied',
    'Payment Method',
    'Description',
  ];

  const rows = transactions.map((tx) => [
    tx.transactionDate,
    tx.title,
    tx.type.toUpperCase(),
    tx.categoryName,
    minorToInputString(tx.amountMinor),
    tx.currency,
    minorToInputString(tx.convertedAmountMinor),
    tx.displayCurrency,
    tx.isConverted ? String(tx.fxRateUsed) : '1',
    tx.paymentMethod,
    tx.description,
  ]);

  const lines = [headers, ...rows].map((row) => row.map((cell) => escapeCsvCell(String(cell))).join(','));
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

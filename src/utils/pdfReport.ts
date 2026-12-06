import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  BudgetSummaryResponse,
  CurrencyCode,
  DashboardSummary,
  FxRateInfo,
  MonthlyProgressRow,
  SavingsGoalRecord,
  SmartInsight,
  TransactionRecord,
} from '../../shared/types.ts';
import { formatCurrency, formatShortDate, getMonthYearLabel } from './currency.ts';

export type ReportType =
  | 'monthly'
  | 'yearly'
  | 'income'
  | 'expense'
  | 'savings'
  | 'category'
  | 'complete';

export interface ReportPayload {
  reportType: ReportType;
  year: number;
  month: number;
  generatedAt: string;
  user: { name: string; email: string };
  displayCurrency: CurrencyCode;
  fxInfo: FxRateInfo;
  dashboard: DashboardSummary;
  yearlySummary: {
    totalIncomeMinor: number;
    totalExpensesMinor: number;
    totalSavingsMinor: number;
    savingsPercentage: number;
  };
  monthlyProgress: MonthlyProgressRow[];
  budgetSummary: BudgetSummaryResponse;
  goals: SavingsGoalRecord[];
  insights: SmartInsight[];
  scopedCategoryBreakdown: Array<{
    categoryName: string;
    color: string;
    amountMinor: number;
    transactionCount: number;
    percentage: number;
  }>;
  transactions: TransactionRecord[];
}

export const REPORT_OPTIONS: Array<{
  id: ReportType;
  label: string;
  description: string;
  scope: 'month' | 'year';
}> = [
  {
    id: 'monthly',
    label: 'Monthly Financial Report',
    description: 'Income, expenses, savings, budget status, and full monthly ledger.',
    scope: 'month',
  },
  {
    id: 'yearly',
    label: 'Yearly Financial Report',
    description: '12-month performance table, annual cashflow chart, and full-year summary.',
    scope: 'year',
  },
  {
    id: 'income',
    label: 'Income Report',
    description: 'Detailed earnings breakdown by source, payment method, and date.',
    scope: 'month',
  },
  {
    id: 'expense',
    label: 'Expense Report',
    description: 'Itemized expenses, category distribution, and budget utilization.',
    scope: 'month',
  },
  {
    id: 'savings',
    label: 'Savings Report',
    description: 'Net savings rate, savings goals progress, and 12-month savings trajectory.',
    scope: 'month',
  },
  {
    id: 'category',
    label: 'Category-wise Expense Report',
    description: 'Deep breakdown of spending shares, counts, and category budget caps.',
    scope: 'month',
  },
  {
    id: 'complete',
    label: 'Complete Financial Summary',
    description: 'Executive dossier combining annual progress, budgets, goals, and all transactions.',
    scope: 'year',
  },
];

let cachedRegularFont: string | null = null;
let cachedBoldFont: string | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function ensureUnicodeFonts(doc: jsPDF): Promise<string> {
  try {
    if (!cachedRegularFont) {
      const regRes = await fetch('/fonts/DejaVuSans.ttf');
      if (regRes.ok) {
        cachedRegularFont = arrayBufferToBase64(await regRes.arrayBuffer());
      }
    }
    if (!cachedBoldFont) {
      const boldRes = await fetch('/fonts/DejaVuSans-Bold.ttf');
      if (boldRes.ok) {
        cachedBoldFont = arrayBufferToBase64(await boldRes.arrayBuffer());
      }
    }
    if (cachedRegularFont && cachedBoldFont) {
      doc.addFileToVFS('DejaVuSans.ttf', cachedRegularFont);
      doc.addFont('DejaVuSans.ttf', 'DejaVuSans', 'normal');
      doc.addFileToVFS('DejaVuSans-Bold.ttf', cachedBoldFont);
      doc.addFont('DejaVuSans-Bold.ttf', 'DejaVuSans', 'bold');
      return 'DejaVuSans';
    }
  } catch {
    // Fallback safely to helvetica if font fetch fails
  }
  return 'helvetica';
}

function renderMonthlyBarChartPng(rows: MonthlyProgressRow[]): string {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const padL = 62;
  const padR = 24;
  const padT = 36;
  const padB = 42;
  const plotW = canvas.width - padL - padR;
  const plotH = canvas.height - padT - padB;

  const maxVal = Math.max(
    1,
    ...rows.map((r) => Math.max(r.incomeMinor / 100, r.expensesMinor / 100))
  );

  // Title & Legend
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('12-Month Income vs. Expenses Overview', padL, 22);

  ctx.fillStyle = '#10b981';
  ctx.fillRect(canvas.width - 210, 10, 12, 12);
  ctx.fillStyle = '#334155';
  ctx.font = '12px sans-serif';
  ctx.fillText('Income', canvas.width - 192, 20);

  ctx.fillStyle = '#ef4444';
  ctx.fillRect(canvas.width - 125, 10, 12, 12);
  ctx.fillStyle = '#334155';
  ctx.fillText('Expenses', canvas.width - 107, 20);

  // Grid lines
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = padT + (plotH * i) / 4;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(canvas.width - padR, y);
    ctx.stroke();
  }

  const groupW = plotW / 12;
  const barW = Math.min(18, groupW * 0.32);

  rows.forEach((r, idx) => {
    const cx = padL + idx * groupW + groupW / 2;
    const incH = ((r.incomeMinor / 100) / maxVal) * plotH;
    const expH = ((r.expensesMinor / 100) / maxVal) * plotH;

    ctx.fillStyle = '#10b981';
    ctx.fillRect(cx - barW - 2, padT + plotH - incH, barW, incH);

    ctx.fillStyle = '#ef4444';
    ctx.fillRect(cx + 2, padT + plotH - expH, barW, expH);

    ctx.fillStyle = '#475569';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(r.monthLabel.slice(0, 3), cx, canvas.height - 16);
  });

  return canvas.toDataURL('image/png');
}

function renderCategoryChartPng(
  categories: ReportPayload['scopedCategoryBreakdown'],
  currency: CurrencyCode
): string {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 290;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('Top Spending Categories', 24, 24);

  const top = categories.slice(0, 6);
  if (top.length === 0) {
    ctx.fillStyle = '#64748b';
    ctx.font = '14px sans-serif';
    ctx.fillText('No expense categories recorded for this reporting period.', 24, 80);
    return canvas.toDataURL('image/png');
  }

  const maxAmt = Math.max(1, ...top.map((c) => c.amountMinor));
  const startY = 48;
  const rowH = 38;
  const barStartX = 200;
  const barMaxW = 520;

  top.forEach((cat, i) => {
    const y = startY + i * rowH;
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(cat.categoryName.slice(0, 22), 24, y + 17);

    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(barStartX, y + 4, barMaxW, 18);

    const w = Math.max(4, (cat.amountMinor / maxAmt) * barMaxW);
    ctx.fillStyle = cat.color || '#3b82f6';
    ctx.fillRect(barStartX, y + 4, w, 18);

    ctx.fillStyle = '#0f172a';
    ctx.font = '12px sans-serif';
    ctx.fillText(
      `${formatCurrency(cat.amountMinor, currency)} (${cat.percentage}%)`,
      barStartX + barMaxW + 16,
      y + 17
    );
  });

  return canvas.toDataURL('image/png');
}

export async function generateFinancialPdf(payload: ReportPayload): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const fontName = await ensureUnicodeFonts(doc);
  doc.setFont(fontName, 'normal');

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;
  const curr = payload.displayCurrency;
  const optionMeta = REPORT_OPTIONS.find((o) => o.id === payload.reportType)!;

  const periodText =
    optionMeta.scope === 'year'
      ? `Full Year ${payload.year}`
      : getMonthYearLabel(payload.year, payload.month);

  // Header Banner
  doc.setFillColor(5, 150, 105);
  doc.rect(0, 0, pageWidth, 88, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont(fontName, 'bold');
  doc.setFontSize(20);
  doc.text('SmartSpend', margin, 36);

  doc.setFont(fontName, 'normal');
  doc.setFontSize(10);
  doc.text('Personal Finance & Wealth Management Report', margin, 54);

  doc.setFont(fontName, 'bold');
  doc.setFontSize(13);
  doc.text(optionMeta.label, pageWidth - margin, 36, { align: 'right' });

  doc.setFont(fontName, 'normal');
  doc.setFontSize(9.5);
  doc.text(`Period: ${periodText}  |  Currency: ${curr}`, pageWidth - margin, 54, {
    align: 'right',
  });
  doc.text(
    `Generated: ${new Date(payload.generatedAt).toLocaleString('en-US')}`,
    pageWidth - margin,
    70,
    { align: 'right' }
  );

  // User metadata strip
  let y = 108;
  doc.setTextColor(15, 23, 42);
  doc.setFont(fontName, 'bold');
  doc.setFontSize(10);
  doc.text(`Prepared for: ${payload.user.name} (${payload.user.email})`, margin, y);
  y += 14;
  doc.setFont(fontName, 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `FX Reference: 1 USD = ₹${payload.fxInfo.usdToInr} (${payload.fxInfo.source}). Original transaction currencies remain untouched.`,
    margin,
    y
  );
  y += 18;

  // Executive Financial Summary KPIs
  const isYearly = optionMeta.scope === 'year';
  const summaryIncome = isYearly
    ? payload.yearlySummary.totalIncomeMinor
    : payload.dashboard.totalIncomeMinor;
  const summaryExpenses = isYearly
    ? payload.yearlySummary.totalExpensesMinor
    : payload.dashboard.totalExpensesMinor;
  const summarySavings = isYearly
    ? payload.yearlySummary.totalSavingsMinor
    : payload.dashboard.totalSavingsMinor;
  const summarySavingsPct = isYearly
    ? payload.yearlySummary.savingsPercentage
    : payload.dashboard.savingsPercentage;

  const kpiBoxes = [
    { label: 'Total Income', val: formatCurrency(summaryIncome, curr) },
    { label: 'Total Expenses', val: formatCurrency(summaryExpenses, curr) },
    {
      label: 'Total Savings',
      val: `${formatCurrency(summarySavings, curr)} (${summarySavingsPct}%)`,
    },
    {
      label: 'Available Balance',
      val: formatCurrency(payload.dashboard.availableBalanceMinor, curr),
    },
  ];

  const boxGap = 10;
  const boxW = (pageWidth - margin * 2 - boxGap * 3) / 4;
  kpiBoxes.forEach((box, i) => {
    const bx = margin + i * (boxW + boxGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(bx, y, boxW, 52, 6, 6, 'FD');

    doc.setFont(fontName, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(box.label, bx + 10, y + 18);

    doc.setFont(fontName, 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(box.val, bx + 10, y + 38, { maxWidth: boxW - 18 });
  });
  y += 68;

  // Monthly Budget Summary strip (where applicable)
  if (payload.dashboard.monthlyBudgetMinor !== null) {
    doc.setFillColor(240, 253, 244);
    doc.setDrawColor(187, 247, 208);
    doc.roundedRect(margin, y, pageWidth - margin * 2, 30, 6, 6, 'FD');
    doc.setFont(fontName, 'bold');
    doc.setFontSize(9);
    doc.setTextColor(6, 95, 70);
    const budgetMsg = `Monthly Budget (${getMonthYearLabel(payload.year, payload.month)}): Limit ${formatCurrency(
      payload.dashboard.monthlyBudgetMinor,
      curr
    )}  |  Spent ${formatCurrency(payload.dashboard.totalExpensesMinor, curr)} (${payload.dashboard.budgetUsagePercentage}%)  |  Remaining ${formatCurrency(
      payload.dashboard.remainingBudgetMinor ?? 0,
      curr
    )}`;
    doc.text(budgetMsg, margin + 12, y + 19, { maxWidth: pageWidth - margin * 2 - 24 });
    y += 44;
  }

  // Embed Visual Charts
  const monthlyBarPng = renderMonthlyBarChartPng(payload.monthlyProgress);
  if (monthlyBarPng && (payload.reportType === 'yearly' || payload.reportType === 'complete' || payload.reportType === 'monthly' || payload.reportType === 'savings')) {
    if (y + 185 > pageHeight - 50) {
      doc.addPage();
      y = 48;
    }
    doc.addImage(monthlyBarPng, 'PNG', margin, y, pageWidth - margin * 2, 168);
    y += 180;
  }

  if (
    payload.scopedCategoryBreakdown.length > 0 &&
    payload.reportType !== 'income' &&
    payload.reportType !== 'savings'
  ) {
    const catPng = renderCategoryChartPng(payload.scopedCategoryBreakdown, curr);
    if (catPng) {
      if (y + 170 > pageHeight - 50) {
        doc.addPage();
        y = 48;
      }
      doc.addImage(catPng, 'PNG', margin, y, pageWidth - margin * 2, 152);
      y += 164;
    }
  }

  // Category-wise Expense Breakdown Table
  if (
    payload.scopedCategoryBreakdown.length > 0 &&
    payload.reportType !== 'income'
  ) {
    if (y > pageHeight - 130) {
      doc.addPage();
      y = 48;
    }
    doc.setFont(fontName, 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('Category-wise Expense Breakdown', margin, y);
    y += 8;

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      styles: { font: fontName, fontSize: 8.5, cellPadding: 5 },
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold' },
      head: [['Category', 'Transactions', 'Total Spent', 'Share %']],
      body: payload.scopedCategoryBreakdown.map((c) => [
        c.categoryName,
        String(c.transactionCount),
        formatCurrency(c.amountMinor, curr),
        `${c.percentage}%`,
      ]),
    });
    y = ((doc as any).lastAutoTable?.finalY ?? y) + 20;
  }

  // 12-Month Progress Table for Yearly / Complete / Savings Reports
  if (
    payload.reportType === 'yearly' ||
    payload.reportType === 'complete' ||
    payload.reportType === 'savings'
  ) {
    if (y > pageHeight - 140) {
      doc.addPage();
      y = 48;
    }
    doc.setFont(fontName, 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(`12-Month Progress (${payload.year})`, margin, y);
    y += 8;

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      styles: { font: fontName, fontSize: 8, cellPadding: 4.5 },
      headStyles: { fillColor: [5, 150, 105], textColor: 255, fontStyle: 'bold' },
      head: [['Month', 'Income', 'Expenses', 'Savings', 'Savings %', 'Budget Status']],
      body: payload.monthlyProgress.map((r) => [
        r.monthLabel,
        formatCurrency(r.incomeMinor, curr),
        formatCurrency(r.expensesMinor, curr),
        formatCurrency(r.savingsMinor, curr),
        r.incomeMinor > 0 ? `${r.savingsPct}%` : '—',
        r.budgetStatus,
      ]),
    });
    y = ((doc as any).lastAutoTable?.finalY ?? y) + 20;
  }

  // Savings Goals Table
  if (
    payload.goals.length > 0 &&
    (payload.reportType === 'savings' ||
      payload.reportType === 'complete' ||
      payload.reportType === 'monthly' ||
      payload.reportType === 'yearly')
  ) {
    if (y > pageHeight - 130) {
      doc.addPage();
      y = 48;
    }
    doc.setFont(fontName, 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('Savings Goals Summary', margin, y);
    y += 8;

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      styles: { font: fontName, fontSize: 8, cellPadding: 4.5 },
      headStyles: { fillColor: [37, 99, 235], textColor: 255, fontStyle: 'bold' },
      head: [['Goal Title', 'Category', 'Saved', 'Target', 'Progress', 'Target Date', 'Status']],
      body: payload.goals.map((g) => [
        g.title,
        g.categoryTag,
        formatCurrency(g.convertedSavedMinor, curr),
        formatCurrency(g.convertedTargetMinor, curr),
        `${g.progressPct}%`,
        formatShortDate(g.targetDate),
        g.status.toUpperCase(),
      ]),
    });
    y = ((doc as any).lastAutoTable?.finalY ?? y) + 20;
  }

  // Detailed Transaction Table
  if (payload.reportType !== 'category') {
    if (y > pageHeight - 140) {
      doc.addPage();
      y = 48;
    }
    doc.setFont(fontName, 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(`Detailed Transaction Ledger (${payload.transactions.length} entries)`, margin, y);
    y += 8;

    if (payload.transactions.length === 0) {
      doc.setFont(fontName, 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(100, 116, 139);
      doc.text('No transactions recorded for this selected reporting scope.', margin, y + 12);
      y += 28;
    } else {
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        styles: { font: fontName, fontSize: 7.8, cellPadding: 4, overflow: 'linebreak' },
        headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold' },
        head: [['Date', 'Title', 'Type', 'Category', 'Method', 'Amount']],
        body: payload.transactions.map((tx) => [
          tx.transactionDate,
          tx.description ? `${tx.title} — ${tx.description}` : tx.title,
          tx.type.toUpperCase(),
          tx.categoryName,
          tx.paymentMethod,
          tx.isConverted
            ? `${formatCurrency(tx.convertedAmountMinor, curr)} (Orig: ${formatCurrency(tx.amountMinor, tx.currency)})`
            : formatCurrency(tx.convertedAmountMinor, curr),
        ]),
      });
      y = ((doc as any).lastAutoTable?.finalY ?? y) + 20;
    }
  }

  // Conclusions & Insights
  if (y > pageHeight - 130) {
    doc.addPage();
    y = 48;
  }
  doc.setFont(fontName, 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('Financial Summary & Conclusions', margin, y);
  y += 14;

  doc.setFont(fontName, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);

  const conclusions = payload.insights.map((ins) => `• ${ins.title}: ${ins.message}`);
  for (const line of conclusions) {
    const wrapped = doc.splitTextToSize(line, pageWidth - margin * 2);
    if (y + wrapped.length * 12 > pageHeight - 45) {
      doc.addPage();
      y = 48;
    }
    doc.text(wrapped, margin, y);
    y += wrapped.length * 12 + 4;
  }

  // Page numbers & footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, pageHeight - 32, pageWidth - margin, pageHeight - 32);
    doc.setFont(fontName, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `SmartSpend Personal Finance • Confidential Report for ${payload.user.name}`,
      margin,
      pageHeight - 18
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 18, { align: 'right' });
  }

  const filenamePeriod =
    optionMeta.scope === 'year'
      ? `${payload.year}`
      : `${payload.year}-${String(payload.month).padStart(2, '0')}`;
  doc.save(`SmartSpend-${payload.reportType}-report-${filenamePeriod}.pdf`);
}

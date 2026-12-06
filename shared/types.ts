export type CurrencyCode = 'INR' | 'USD';
export type ThemeMode = 'light' | 'dark';
export type TransactionType = 'income' | 'expense' | 'transfer';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  openingBalanceMinor: number;
  openingBalanceCurrency: CurrencyCode;
  createdAt: string;
}

export interface UserPreferences {
  preferredCurrency: CurrencyCode;
  theme: ThemeMode;
  notifyBudget75: boolean;
  notifyBudget90: boolean;
  notifyBudget100: boolean;
  notifyUnusualSpend: boolean;
  notifySavingsMilestone: boolean;
  notifyMonthlySummary: boolean;
  onboardingCompleted: boolean;
}

export interface AuthUserState {
  user: UserProfile;
  preferences: UserPreferences;
}

export interface CategoryRecord {
  id: string;
  type: 'income' | 'expense';
  name: string;
  icon: string;
  color: string;
  isDefault: boolean;
}

export interface FxRateInfo {
  usdToInr: number;
  inrToUsd: number;
  source: string;
  fetchedAt: string;
  isLive: boolean;
}

export interface TransactionRecord {
  id: string;
  type: TransactionType;
  title: string;
  categoryId: string | null;
  categoryName: string;
  categoryColor?: string;
  amountMinor: number;
  currency: CurrencyCode;
  convertedAmountMinor: number;
  displayCurrency: CurrencyCode;
  isConverted: boolean;
  fxRateUsed: number;
  transactionDate: string;
  paymentMethod: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryBreakdownItem {
  categoryId: string | null;
  categoryName: string;
  color: string;
  amountMinor: number;
  transactionCount: number;
  percentage: number;
  budgetLimitMinor: number | null;
  budgetUsagePct: number | null;
  isOverBudget: boolean;
}

export interface DashboardSummary {
  year: number;
  month: number;
  displayCurrency: CurrencyCode;
  fxInfo: FxRateInfo;
  hasConvertedItems: boolean;
  totalIncomeMinor: number;
  totalExpensesMinor: number;
  totalSavingsMinor: number;
  savingsPercentage: number;
  availableBalanceMinor: number;
  openingBalanceConvertedMinor: number;
  monthlyBudgetMinor: number | null;
  remainingBudgetMinor: number | null;
  budgetUsagePercentage: number;
  dailySpendingSeries: Array<{
    day: string;
    date: string;
    expensesMinor: number;
    incomeMinor: number;
  }>;
  categoryBreakdown: CategoryBreakdownItem[];
  recentTransactions: TransactionRecord[];
  activeGoalsSummary: {
    activeCount: number;
    completedCount: number;
    totalTargetMinor: number;
    totalSavedMinor: number;
    overallProgressPct: number;
  };
}

export interface PeriodSummaryTotals {
  dailyMinor: number;
  weeklyMinor: number;
  monthlyMinor: number;
  yearlyMinor: number;
  displayCurrency: CurrencyCode;
}

export interface MonthlyProgressRow {
  year: number;
  month: number;
  monthLabel: string;
  incomeMinor: number;
  expensesMinor: number;
  savingsMinor: number;
  savingsPct: number;
  expenseChangeMinor: number | null;
  expenseChangePct: number | null;
  savingsChangeMinor: number | null;
  budgetLimitMinor: number | null;
  budgetUsagePct: number | null;
  budgetStatus: 'Within Budget' | 'Near Limit' | 'Over Budget' | 'No Budget';
  transactionCount: number;
}

export interface BudgetSummaryResponse {
  year: number;
  month: number;
  displayCurrency: CurrencyCode;
  overallBudget: {
    id: string | null;
    limitMinor: number | null;
    currency: CurrencyCode;
    convertedLimitMinor: number | null;
    spentMinor: number;
    remainingMinor: number | null;
    usagePct: number;
    status: 'within' | 'warning_75' | 'warning_90' | 'exceeded' | 'unset';
  };
  categoryBudgets: Array<{
    categoryId: string;
    categoryName: string;
    categoryColor: string;
    limitMinor: number | null;
    originalCurrency: CurrencyCode | null;
    convertedLimitMinor: number | null;
    spentMinor: number;
    remainingMinor: number | null;
    usagePct: number;
    status: 'within' | 'warning_75' | 'warning_90' | 'exceeded' | 'unset';
  }>;
  totalCategoryLimitsMinor: number;
}

export interface SavingsContributionRecord {
  id: string;
  goalId: string;
  amountMinor: number;
  currency: CurrencyCode;
  convertedAmountMinor: number;
  contributionDate: string;
  note: string;
  createdAt: string;
}

export interface SavingsGoalRecord {
  id: string;
  title: string;
  categoryTag: string;
  targetAmountMinor: number;
  savedAmountMinor: number;
  currency: CurrencyCode;
  convertedTargetMinor: number;
  convertedSavedMinor: number;
  remainingMinor: number;
  displayCurrency: CurrencyCode;
  isConverted: boolean;
  progressPct: number;
  targetDate: string;
  estimatedMonthlyRequiredMinor: number | null;
  monthsRemaining: number;
  status: 'active' | 'completed';
  contributions: SavingsContributionRecord[];
  createdAt: string;
}

export interface AnalyticsResponse {
  year: number;
  month: number;
  displayCurrency: CurrencyCode;
  fxInfo: FxRateInfo;
  kpis: {
    totalMonthlyExpensesMinor: number;
    totalMonthlyIncomeMinor: number;
    highestSpendingCategory: { name: string; amountMinor: number; percentage: number } | null;
    lowestSpendingCategory: { name: string; amountMinor: number; percentage: number } | null;
    averageDailyExpensesMinor: number;
    averageWeeklyExpensesMinor: number;
    incomeSpentPct: number;
    incomeSavedPct: number;
    momExpenseChangeMinor: number | null;
    momExpenseChangePct: number | null;
  };
  categoryPieData: CategoryBreakdownItem[];
  monthlyIncomeVsExpense: Array<{
    month: number;
    monthLabel: string;
    incomeMinor: number;
    expensesMinor: number;
    savingsMinor: number;
    cumulativeSavingsMinor: number;
  }>;
  spendingTrendLine: Array<{
    label: string;
    date: string;
    expensesMinor: number;
    cumulativeExpensesMinor: number;
  }>;
}

export interface SmartInsight {
  id: string;
  category: 'spending' | 'savings' | 'budget' | 'trend' | 'category';
  severity: 'info' | 'positive' | 'warning' | 'alert';
  title: string;
  message: string;
}

export interface NotificationRecord {
  id: string;
  type: string;
  title: string;
  message: string;
  severity: 'info' | 'success' | 'warning' | 'danger';
  isRead: boolean;
  createdAt: string;
}

export const DEFAULT_INCOME_CATEGORIES = [
  { name: 'Salary', icon: 'Briefcase', color: '#10b981' },
  { name: 'Freelancing', icon: 'Laptop', color: '#06b6d4' },
  { name: 'Business', icon: 'Building2', color: '#3b82f6' },
  { name: 'Investments', icon: 'TrendingUp', color: '#8b5cf6' },
  { name: 'Allowance', icon: 'Wallet', color: '#f59e0b' },
  { name: 'Gifts', icon: 'Gift', color: '#ec4899' },
  { name: 'Other income', icon: 'PlusCircle', color: '#64748b' },
] as const;

export const DEFAULT_EXPENSE_CATEGORIES = [
  { name: 'Food', icon: 'Utensils', color: '#f97316' },
  { name: 'Transportation', icon: 'Car', color: '#3b82f6' },
  { name: 'Shopping', icon: 'ShoppingBag', color: '#ec4899' },
  { name: 'Education', icon: 'GraduationCap', color: '#8b5cf6' },
  { name: 'Rent', icon: 'Home', color: '#6366f1' },
  { name: 'Electricity', icon: 'Zap', color: '#eab308' },
  { name: 'Internet', icon: 'Wifi', color: '#06b6d4' },
  { name: 'Entertainment', icon: 'Film', color: '#a855f7' },
  { name: 'Healthcare', icon: 'HeartPulse', color: '#ef4444' },
  { name: 'Travel', icon: 'Plane', color: '#14b8a6' },
  { name: 'Subscriptions', icon: 'Repeat', color: '#0ea5e9' },
  { name: 'Other expenses', icon: 'Receipt', color: '#64748b' },
] as const;

export const PAYMENT_METHODS = [
  'UPI',
  'Bank Transfer',
  'Debit Card',
  'Credit Card',
  'Cash',
  'Digital Wallet',
  'Cheque',
  'Other',
] as const;

export const SAVINGS_GOAL_TEMPLATES = [
  { title: 'Emergency Fund', categoryTag: 'Emergency Fund' },
  { title: 'Buy a Laptop', categoryTag: 'Electronics' },
  { title: 'Purchase a Mobile Phone', categoryTag: 'Electronics' },
  { title: 'College Fees', categoryTag: 'Education' },
  { title: 'Travel Fund', categoryTag: 'Travel Fund' },
  { title: 'Personal Savings', categoryTag: 'Personal Savings' },
] as const;

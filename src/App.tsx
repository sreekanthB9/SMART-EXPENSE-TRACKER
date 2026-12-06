import React from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { FinanceProvider, useFinance } from './context/FinanceContext.tsx';
import { AppShell } from './components/layout/AppShell.tsx';
import { ToastContainer } from './components/common/UI.tsx';
import { TransactionModal } from './components/transactions/TransactionModal.tsx';
import { AuthPage } from './pages/AuthPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { TransactionsPage } from './pages/TransactionsPage.tsx';
import { IncomePage } from './pages/IncomePage.tsx';
import { ExpensesPage } from './pages/ExpensesPage.tsx';
import { BudgetsPage } from './pages/BudgetsPage.tsx';
import { SavingsGoalsPage } from './pages/SavingsGoalsPage.tsx';
import { AnalyticsPage } from './pages/AnalyticsPage.tsx';
import { MonthlyProgressPage } from './pages/MonthlyProgressPage.tsx';
import { ReportsPage } from './pages/ReportsPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';

const AuthenticatedWorkspace: React.FC = () => {
  const { activeSection } = useFinance();

  const renderSection = () => {
    switch (activeSection) {
      case 'dashboard':
        return <DashboardPage />;
      case 'transactions':
        return <TransactionsPage />;
      case 'income':
        return <IncomePage />;
      case 'expenses':
        return <ExpensesPage />;
      case 'budgets':
        return <BudgetsPage />;
      case 'goals':
        return <SavingsGoalsPage />;
      case 'analytics':
        return <AnalyticsPage />;
      case 'progress':
        return <MonthlyProgressPage />;
      case 'reports':
        return <ReportsPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <AppShell>
      {renderSection()}
      <TransactionModal />
    </AppShell>
  );
};

const RootRouter: React.FC = () => {
  const { authState, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 animate-spin rounded-full border-4 border-emerald-600 border-t-transparent" />
          <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">
            Loading SmartSpend...
          </div>
        </div>
      </div>
    );
  }

  if (!authState) {
    return <AuthPage />;
  }

  return <AuthenticatedWorkspace />;
};

export function App() {
  return (
    <AuthProvider>
      <FinanceProvider>
        <RootRouter />
        <ToastContainer />
      </FinanceProvider>
    </AuthProvider>
  );
}

export default App;

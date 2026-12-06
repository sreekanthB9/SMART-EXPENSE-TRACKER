import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { CategoryRecord, NotificationRecord, TransactionRecord } from '../../shared/types.ts';
import { apiRequest } from '../utils/api.ts';
import { useAuth } from './AuthContext.tsx';

export type NavSection =
  | 'dashboard'
  | 'transactions'
  | 'income'
  | 'expenses'
  | 'budgets'
  | 'goals'
  | 'analytics'
  | 'progress'
  | 'reports'
  | 'settings';

export interface ToastItem {
  id: string;
  message: string;
  variant: 'success' | 'error' | 'info';
}

interface TransactionModalState {
  isOpen: boolean;
  defaultType: 'income' | 'expense';
  editingTransaction: TransactionRecord | null;
}

interface FinanceContextValue {
  activeSection: NavSection;
  setActiveSection: (section: NavSection) => void;
  selectedYear: number;
  selectedMonth: number;
  setYearMonth: (year: number, month: number) => void;
  prevMonth: () => void;
  nextMonth: () => void;
  categories: CategoryRecord[];
  refreshCategories: () => Promise<void>;
  notifications: NotificationRecord[];
  unreadCount: number;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  deleteNotification: (id: string) => Promise<void>;
  dataVersion: number;
  invalidateData: () => void;
  toasts: ToastItem[];
  showToast: (message: string, variant?: 'success' | 'error' | 'info') => void;
  dismissToast: (id: string) => void;
  txModal: TransactionModalState;
  openAddTransaction: (type?: 'income' | 'expense') => void;
  openEditTransaction: (tx: TransactionRecord) => void;
  closeTransactionModal: () => void;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

export const FinanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { authState } = useAuth();
  const now = new Date();

  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [dataVersion, setDataVersion] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [txModal, setTxModal] = useState<TransactionModalState>({
    isOpen: false,
    defaultType: 'expense',
    editingTransaction: null,
  });

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, variant: 'success' | 'error' | 'info' = 'success') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, message, variant }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 4200);
    },
    [dismissToast]
  );

  const setYearMonth = useCallback((year: number, month: number) => {
    setSelectedYear(year);
    setSelectedMonth(month);
  }, []);

  const prevMonth = useCallback(() => {
    setSelectedMonth((m) => {
      if (m === 1) {
        setSelectedYear((y) => y - 1);
        return 12;
      }
      return m - 1;
    });
  }, []);

  const nextMonth = useCallback(() => {
    setSelectedMonth((m) => {
      if (m === 12) {
        setSelectedYear((y) => y + 1);
        return 1;
      }
      return m + 1;
    });
  }, []);

  const refreshCategories = useCallback(async () => {
    if (!authState) {
      setCategories([]);
      return;
    }
    const res = await apiRequest<{ categories: CategoryRecord[] }>('/api/transactions/categories');
    setCategories(res.categories);
  }, [authState]);

  const refreshNotifications = useCallback(async () => {
    if (!authState) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    const res = await apiRequest<{ notifications: NotificationRecord[]; unreadCount: number }>(
      '/api/notifications'
    );
    setNotifications(res.notifications);
    setUnreadCount(res.unreadCount);
  }, [authState]);

  const invalidateData = useCallback(() => {
    setDataVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    if (authState) {
      refreshCategories().catch(() => {});
      refreshNotifications().catch(() => {});
    } else {
      setCategories([]);
      setNotifications([]);
      setUnreadCount(0);
      setActiveSection('dashboard');
    }
  }, [authState, dataVersion, refreshCategories, refreshNotifications]);

  const markNotificationRead = useCallback(async (id: string) => {
    await apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    setUnreadCount((c) => Math.max(0, c - 1));
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    await apiRequest('/api/notifications/mark-all-read', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
  }, []);

  const deleteNotification = useCallback(async (id: string) => {
    await apiRequest(`/api/notifications/${id}`, { method: 'DELETE' });
    setNotifications((prev) => {
      const target = prev.find((n) => n.id === id);
      if (target && !target.isRead) {
        setUnreadCount((c) => Math.max(0, c - 1));
      }
      return prev.filter((n) => n.id !== id);
    });
  }, []);

  const openAddTransaction = useCallback((type: 'income' | 'expense' = 'expense') => {
    setTxModal({
      isOpen: true,
      defaultType: type,
      editingTransaction: null,
    });
  }, []);

  const openEditTransaction = useCallback((tx: TransactionRecord) => {
    setTxModal({
      isOpen: true,
      defaultType: tx.type === 'income' ? 'income' : 'expense',
      editingTransaction: tx,
    });
  }, []);

  const closeTransactionModal = useCallback(() => {
    setTxModal((prev) => ({ ...prev, isOpen: false, editingTransaction: null }));
  }, []);

  return (
    <FinanceContext.Provider
      value={{
        activeSection,
        setActiveSection,
        selectedYear,
        selectedMonth,
        setYearMonth,
        prevMonth,
        nextMonth,
        categories,
        refreshCategories,
        notifications,
        unreadCount,
        refreshNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        deleteNotification,
        dataVersion,
        invalidateData,
        toasts,
        showToast,
        dismissToast,
        txModal,
        openAddTransaction,
        openEditTransaction,
        closeTransactionModal,
      }}
    >
      {children}
    </FinanceContext.Provider>
  );
};

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used inside FinanceProvider');
  return ctx;
}

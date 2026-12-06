import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { AuthUserState, CurrencyCode, FxRateInfo, ThemeMode, UserPreferences } from '../../shared/types.ts';
import { apiRequest } from '../utils/api.ts';

interface AuthContextValue {
  authState: AuthUserState | null;
  fxInfo: FxRateInfo | null;
  loading: boolean;
  guestTheme: ThemeMode;
  setGuestTheme: (theme: ThemeMode) => void;
  refreshMe: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    preferredCurrency: CurrencyCode;
    openingBalanceMinor: number;
  }) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (payload: {
    name: string;
    email: string;
    openingBalanceMinor: number;
    openingBalanceCurrency: CurrencyCode;
  }) => Promise<void>;
  updatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  refreshFx: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authState, setAuthState] = useState<AuthUserState | null>(null);
  const [fxInfo, setFxInfo] = useState<FxRateInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [guestTheme, setGuestTheme] = useState<ThemeMode>('light');

  const activeTheme = authState ? authState.preferences.theme : guestTheme;

  useEffect(() => {
    const root = document.documentElement;
    if (activeTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [activeTheme]);

  const refreshMe = useCallback(async () => {
    try {
      const res = await apiRequest<AuthUserState & { fxInfo: FxRateInfo }>('/api/auth/me');
      setAuthState({ user: res.user, preferences: res.preferences });
      setFxInfo(res.fxInfo);
    } catch {
      setAuthState(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiRequest<AuthUserState & { fxInfo: FxRateInfo }>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    setAuthState({ user: res.user, preferences: res.preferences });
    setFxInfo(res.fxInfo);
  }, []);

  const register = useCallback(
    async (payload: {
      name: string;
      email: string;
      password: string;
      preferredCurrency: CurrencyCode;
      openingBalanceMinor: number;
    }) => {
      const res = await apiRequest<AuthUserState & { fxInfo: FxRateInfo }>('/api/auth/register', {
        method: 'POST',
        body: payload,
      });
      setAuthState({ user: res.user, preferences: res.preferences });
      setFxInfo(res.fxInfo);
    },
    []
  );

  const logout = useCallback(async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    setAuthState(null);
  }, []);

  const updateProfile = useCallback(
    async (payload: {
      name: string;
      email: string;
      openingBalanceMinor: number;
      openingBalanceCurrency: CurrencyCode;
    }) => {
      const res = await apiRequest<AuthUserState & { fxInfo: FxRateInfo }>(
        '/api/settings/profile',
        {
          method: 'PUT',
          body: payload,
        }
      );
      setAuthState({ user: res.user, preferences: res.preferences });
      setFxInfo(res.fxInfo);
    },
    []
  );

  const updatePreferences = useCallback(async (patch: Partial<UserPreferences>) => {
    const res = await apiRequest<AuthUserState & { fxInfo: FxRateInfo }>(
      '/api/settings/preferences',
      {
        method: 'PUT',
        body: patch,
      }
    );
    setAuthState({ user: res.user, preferences: res.preferences });
    setFxInfo(res.fxInfo);
  }, []);

  const refreshFx = useCallback(async () => {
    const res = await apiRequest<{ fxInfo: FxRateInfo }>('/api/settings/fx/refresh', {
      method: 'POST',
    });
    setFxInfo(res.fxInfo);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        authState,
        fxInfo,
        loading,
        guestTheme,
        setGuestTheme,
        refreshMe,
        login,
        register,
        logout,
        updateProfile,
        updatePreferences,
        refreshFx,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

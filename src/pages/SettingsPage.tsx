import React, { useEffect, useState } from 'react';
import {
  Bell,
  Coins,
  KeyRound,
  LogOut,
  Moon,
  RefreshCw,
  Save,
  Sun,
  User,
} from 'lucide-react';
import type { CurrencyCode, UserPreferences } from '../../shared/types.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useFinance } from '../context/FinanceContext.tsx';
import { apiRequest } from '../utils/api.ts';
import { minorToInputString, parseMajorToMinor } from '../utils/currency.ts';

export const SettingsPage: React.FC = () => {
  const { authState, fxInfo, updateProfile, updatePreferences, refreshFx, logout } = useAuth();
  const { invalidateData, showToast } = useFinance();

  const user = authState!.user;
  const prefs = authState!.preferences;

  // Profile form
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [openingBalance, setOpeningBalance] = useState(
    minorToInputString(user.openingBalanceMinor)
  );
  const [openingCurrency, setOpeningCurrency] = useState<CurrencyCode>(
    user.openingBalanceCurrency
  );
  const [savingProfile, setSavingProfile] = useState(false);

  // Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [refreshingFx, setRefreshingFx] = useState(false);

  useEffect(() => {
    setName(user.name);
    setEmail(user.email);
    setOpeningBalance(minorToInputString(user.openingBalanceMinor));
    setOpeningCurrency(user.openingBalanceCurrency);
  }, [user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const openingMinor = parseMajorToMinor(openingBalance || '0');
    if (openingMinor === null || openingMinor < 0) {
      showToast('Opening balance must be zero or positive.', 'error');
      return;
    }

    setSavingProfile(true);
    try {
      await updateProfile({
        name: name.trim(),
        email: email.trim(),
        openingBalanceMinor: openingMinor,
        openingBalanceCurrency: openingCurrency,
      });
      invalidateData();
      showToast('Profile and opening balance updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save profile', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCurrencyChange = async (currency: CurrencyCode) => {
    if (currency === prefs.preferredCurrency) return;
    try {
      await updatePreferences({ preferredCurrency: currency });
      invalidateData();
      showToast(
        `Account currency updated to ${currency === 'INR' ? 'INR (₹)' : 'USD ($)'}.`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update currency', 'error');
    }
  };

  const handleTogglePref = async (key: keyof UserPreferences, val: boolean | string) => {
    try {
      await updatePreferences({ [key]: val } as Partial<UserPreferences>);
      invalidateData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save preference', 'error');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    try {
      await apiRequest('/api/settings/password', {
        method: 'PUT',
        body: { currentPassword, newPassword },
      });
      setCurrentPassword('');
      setNewPassword('');
      showToast('Password updated successfully.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update password', 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleRefreshFx = async () => {
    setRefreshingFx(true);
    try {
      await refreshFx();
      invalidateData();
      showToast('Exchange rate refreshed.', 'info');
    } catch {
      showToast('Unable to refresh live rate; using cached rate.', 'info');
    } finally {
      setRefreshingFx(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h2 className="text-xl font-extrabold text-slate-900 dark:text-white sm:text-2xl">
          Account Settings &amp; Preferences
        </h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Manage your profile, preferred display currency, appearance, notification rules, and security.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Profile & Opening Balance */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <User className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Profile &amp; Opening Balance
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Used on your dashboard, reports, and Available Balance calculation
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Full Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-hidden focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-hidden focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  Opening Balance
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-bold tabular-nums outline-hidden focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  Currency
                </label>
                <select
                  value={openingCurrency}
                  onChange={(e) => setOpeningCurrency(e.target.value as CurrencyCode)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {savingProfile ? 'Saving...' : 'Save Profile'}
            </button>
          </form>
        </div>

        {/* Currency & Theme Preferences */}
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                <Coins className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Currency Management
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Historical transactions retain their original currency; totals convert cleanly.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {[
                { code: 'INR' as const, symbol: '₹', label: 'Indian Rupee (INR)', sample: '₹1,25,000.00' },
                { code: 'USD' as const, symbol: '$', label: 'US Dollar (USD)', sample: '$1,250.00' },
              ].map((c) => {
                const active = prefs.preferredCurrency === c.code;
                return (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => handleCurrencyChange(c.code)}
                    className={`rounded-xl border p-3.5 text-left transition ${
                      active
                        ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-500/20 dark:border-emerald-500 dark:bg-emerald-950/50'
                        : 'border-slate-200 hover:border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    <div className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400">
                      {c.symbol}
                    </div>
                    <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                      {c.label}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">{c.sample}</div>
                  </button>
                );
              })}
            </div>

            {fxInfo && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs dark:bg-slate-800/60">
                <div>
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    1 USD = ₹{fxInfo.usdToInr}
                  </span>
                  <span className="ml-2 text-slate-500 dark:text-slate-400">
                    ({fxInfo.source})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleRefreshFx}
                  disabled={refreshingFx}
                  className="inline-flex items-center gap-1 font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${refreshingFx ? 'animate-spin' : ''}`} />
                  Refresh Rate
                </button>
              </div>
            )}
          </div>

          {/* Appearance Theme */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Appearance Mode
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Switch between clean daylight and low-glare dark mode
                </p>
              </div>
              <div className="flex rounded-xl border border-slate-200 p-1 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => handleTogglePref('theme', 'light')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    prefs.theme === 'light'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Sun className="h-3.5 w-3.5" /> Light
                </button>
                <button
                  type="button"
                  onClick={() => handleTogglePref('theme', 'dark')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    prefs.theme === 'dark'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5" /> Dark
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Notification Preferences */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
              <Bell className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Notification Preferences
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Control which financial alerts SmartSpend generates for your account
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {[
              {
                key: 'notifyBudget75' as const,
                title: '75% Budget Warning',
                desc: 'Alert when overall or category spending reaches 75% of limit',
              },
              {
                key: 'notifyBudget90' as const,
                title: '90% Budget Critical Alert',
                desc: 'Alert when spending reaches 90% of monthly or category budget',
              },
              {
                key: 'notifyBudget100' as const,
                title: '100% Budget Exceeded Alert',
                desc: 'Alert immediately when spending surpasses your budget limit',
              },
              {
                key: 'notifyUnusualSpend' as const,
                title: 'Unusual Spending Spike',
                desc: 'Alert when monthly expenses jump 40%+ above the previous month',
              },
              {
                key: 'notifySavingsMilestone' as const,
                title: 'Savings Goal Milestones',
                desc: 'Celebrate 50%, 75%, and 100% progress on active savings goals',
              },
              {
                key: 'notifyMonthlySummary' as const,
                title: 'Monthly Financial Summary Ready',
                desc: 'Notify when a completed month statement is ready for PDF export',
              },
            ].map((item) => {
              const checked = prefs[item.key];
              return (
                <label
                  key={item.key}
                  className="flex cursor-pointer items-center justify-between gap-4 py-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {item.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">{item.desc}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => handleTogglePref(item.key, e.target.checked)}
                    className="h-4 w-4 rounded accent-emerald-600"
                  />
                </label>
              );
            })}
          </div>
        </div>

        {/* Security & Password */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Security &amp; Password
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Change your password or sign out of your current session
              </p>
            </div>
          </div>

          <form onSubmit={handleChangePassword} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Current Password
              </label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-hidden focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                New Password (min 8 characters)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-hidden focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="submit"
                disabled={savingPassword}
                className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-700"
              >
                {savingPassword ? 'Updating...' : 'Update Password'}
              </button>

              <button
                type="button"
                onClick={() => logout()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-4 py-2.5 text-sm font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/60"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

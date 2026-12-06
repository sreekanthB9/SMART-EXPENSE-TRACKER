import React, { useState } from 'react';
import {
  CheckCircle2,
  FileText,
  KeyRound,
  Lock,
  Mail,
  Moon,
  PiggyBank,
  ShieldCheck,
  Sun,
  TrendingUp,
  User,
} from 'lucide-react';
import type { CurrencyCode } from '../../shared/types.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../utils/api.ts';
import { parseMajorToMinor } from '../utils/currency.ts';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

export const AuthPage: React.FC = () => {
  const { login, register, guestTheme, setGuestTheme } = useAuth();
  const [mode, setMode] = useState<AuthMode>('login');

  // Shared form fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [preferredCurrency, setPreferredCurrency] = useState<CurrencyCode>('INR');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [devResetTokenPreview, setDevResetTokenPreview] = useState('');

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError('');
    setInfoMessage('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    setSubmitting(true);

    try {
      if (mode === 'login') {
        await login(email.trim(), password);
      } else if (mode === 'register') {
        const openingMinor = parseMajorToMinor(openingBalance || '0');
        if (openingMinor === null || openingMinor < 0) {
          setError('Opening balance must be zero or a positive number (up to 2 decimals).');
          setSubmitting(false);
          return;
        }
        await register({
          name: name.trim(),
          email: email.trim(),
          password,
          preferredCurrency,
          openingBalanceMinor: openingMinor,
        });
      } else if (mode === 'forgot') {
        const res = await apiRequest<{
          ok: boolean;
          message: string;
          devResetToken?: string;
        }>('/api/auth/forgot-password', {
          method: 'POST',
          body: { email: email.trim() },
        });
        setInfoMessage(res.message);
        if (res.devResetToken) {
          setDevResetTokenPreview(res.devResetToken);
        }
      } else if (mode === 'reset') {
        const res = await apiRequest<{ ok: boolean; message: string }>('/api/auth/reset-password', {
          method: 'POST',
          body: { token: resetToken.trim(), newPassword },
        });
        setInfoMessage(res.message);
        setPassword('');
        setNewPassword('');
        setResetToken('');
        setMode('login');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto flex min-h-screen max-w-6xl flex-col justify-center px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
              <PiggyBank className="h-5 w-5" />
            </div>
            <div>
              <span className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                SmartSpend
              </span>
              <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                Personal Finance
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setGuestTheme(guestTheme === 'dark' ? 'light' : 'dark')}
            aria-label="Toggle theme"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {guestTheme === 'dark' ? (
              <>
                <Sun className="h-4 w-4 text-amber-400" /> Light Mode
              </>
            ) : (
              <>
                <Moon className="h-4 w-4" /> Dark Mode
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
          {/* Left Hero Value Proposition */}
          <div className="space-y-6 lg:col-span-6">
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
                Clarity over every rupee &amp; dollar you earn, spend, and save.
              </h1>
              <p className="mt-3 text-base leading-relaxed text-slate-600 dark:text-slate-300">
                SmartSpend is a private, full-featured personal finance workspace built for real
                daily budgeting, multi-currency precision, goal tracking, and commercial-grade PDF
                financial reporting.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {[
                {
                  icon: TrendingUp,
                  title: 'Live Financial Intelligence',
                  desc: 'Track monthly income, expenses, net savings, and available balance in real time.',
                },
                {
                  icon: ShieldCheck,
                  title: 'Private Per-User Ledger',
                  desc: 'Dedicated authenticated accounts with persistent server-side database storage.',
                },
                {
                  icon: CheckCircle2,
                  title: 'INR ₹ & USD $ Support',
                  desc: 'Select your preferred currency during onboarding without mixing raw figures.',
                },
                {
                  icon: FileText,
                  title: 'Multi-Page PDF Reports',
                  desc: 'Export formatted monthly, yearly, category, and executive summaries anytime.',
                },
              ].map((feat) => {
                const Icon = feat.icon;
                return (
                  <div
                    key={feat.title}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {feat.title}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {feat.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Auth Card */}
          <div className="lg:col-span-6">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:p-8">
              <div className="mb-6 grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`rounded-xl py-2.5 text-sm font-semibold transition ${
                    mode === 'login'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  Log In
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className={`rounded-xl py-2.5 text-sm font-semibold transition ${
                    mode === 'register'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {error && (
                <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-200">
                  {error}
                </div>
              )}

              {infoMessage && (
                <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-200">
                  {infoMessage}
                </div>
              )}

              {devResetTokenPreview && mode === 'forgot' && (
                <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
                  <div className="font-bold">Local Development Mail Preview</div>
                  <p className="mt-1 break-all">
                    Reset Token: <code className="font-mono font-bold">{devResetTokenPreview}</code>
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setResetToken(devResetTokenPreview);
                      switchMode('reset');
                    }}
                    className="mt-2 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                  >
                    Proceed to Reset Password →
                  </button>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'register' && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                      Full Name
                    </label>
                    <div className="relative">
                      <User className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Aarav Sharma"
                        className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3.5 pl-10 text-sm outline-hidden focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </div>
                  </div>
                )}

                {(mode === 'login' || mode === 'register' || mode === 'forgot') && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3.5 pl-10 text-sm outline-hidden focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </div>
                  </div>
                )}

                {(mode === 'login' || mode === 'register') && (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                        Password
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => switchMode('forgot')}
                          className="text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
                      <input
                        type="password"
                        required
                        minLength={mode === 'register' ? 8 : 1}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                        className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3.5 pl-10 text-sm outline-hidden focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </div>
                  </div>
                )}

                {mode === 'register' && (
                  <>
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                        Preferred Currency (Onboarding)
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        {[
                          {
                            code: 'INR' as const,
                            symbol: '₹',
                            title: 'Indian Rupee',
                            sub: 'INR • ₹1,25,000',
                          },
                          {
                            code: 'USD' as const,
                            symbol: '$',
                            title: 'US Dollar',
                            sub: 'USD • $1,250.00',
                          },
                        ].map((c) => {
                          const selected = preferredCurrency === c.code;
                          return (
                            <button
                              key={c.code}
                              type="button"
                              onClick={() => setPreferredCurrency(c.code)}
                              className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${
                                selected
                                  ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-500/20 dark:border-emerald-500 dark:bg-emerald-950/50'
                                  : 'border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600'
                              }`}
                            >
                              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-base font-extrabold text-emerald-600 shadow-2xs dark:bg-slate-800 dark:text-emerald-400">
                                {c.symbol}
                              </span>
                              <div>
                                <div className="text-sm font-bold text-slate-900 dark:text-white">
                                  {c.title}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {c.sub}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                        Opening Balance ({preferredCurrency === 'INR' ? '₹' : '$'}) — Optional
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={openingBalance}
                        onChange={(e) => setOpeningBalance(e.target.value)}
                        placeholder="0.00"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold tabular-nums outline-hidden focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </div>
                  </>
                )}

                {mode === 'reset' && (
                  <>
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                        Reset Token
                      </label>
                      <div className="relative">
                        <KeyRound className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
                        <input
                          type="text"
                          required
                          value={resetToken}
                          onChange={(e) => setResetToken(e.target.value)}
                          placeholder="Paste your password reset token"
                          className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3.5 pl-10 font-mono text-xs outline-hidden focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                        New Password
                      </label>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
                        <input
                          type="password"
                          required
                          minLength={8}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Minimum 8 characters"
                          className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3.5 pl-10 text-sm outline-hidden focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        />
                      </div>
                    </div>
                  </>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
                >
                  {submitting
                    ? 'Please wait...'
                    : mode === 'login'
                      ? 'Sign In to SmartSpend'
                      : mode === 'register'
                        ? 'Create Account & Start Tracking'
                        : mode === 'forgot'
                          ? 'Request Password Reset'
                          : 'Update Password'}
                </button>
              </form>

              {(mode === 'forgot' || mode === 'reset') && (
                <div className="mt-4 flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="font-semibold text-slate-600 hover:text-emerald-600 dark:text-slate-400"
                  >
                    ← Back to Log In
                  </button>
                  {mode === 'forgot' ? (
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                    >
                      Already have a token?
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                    >
                      Request new token
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

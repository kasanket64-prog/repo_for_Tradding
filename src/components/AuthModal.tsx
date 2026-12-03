'use client';

import { useState, type FormEvent } from 'react';
import { CheckCircle2, LogOut, ShieldCheck, UserCheck, X } from 'lucide-react';
import type { PublicUser } from '@/lib/db/repositories';

interface AuthModalProps {
  open: boolean;
  user: PublicUser | null;
  watchlistCount: number;
  onClose: () => void;
  onAuthChange: (user: PublicUser | null) => void;
}

export function AuthModal({
  open,
  user,
  watchlistCount,
  onClose,
  onAuthChange,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        mode === 'login' ? { email, password } : { email, name, password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as { user?: PublicUser; error?: string };
      if (!res.ok || !data.user) {
        setError(data.error ?? 'Authentication failed');
        return;
      }

      onAuthChange(data.user);
      setPassword('');
      onClose();
    } catch {
      setError('Network error while contacting authentication service');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      onAuthChange(null);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Account authentication"
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-panel)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--ob-border)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <h2 className="font-mono text-sm font-bold text-[var(--ob-text)]">
              {user ? 'Trader Account' : 'OrderBlock Terminal Account'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account modal"
            className="rounded-lg border border-[var(--ob-border)] p-1 text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5">
          {user ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-sans text-sm font-bold text-[var(--ob-text)]">
                      {user.name}
                    </div>
                    <div className="font-mono text-xs text-[var(--ob-text-muted)]">
                      {user.email}
                    </div>
                  </div>
                  <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-400">
                    FREE OPEN ACCESS
                  </span>
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-card)] p-3 font-mono text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[var(--ob-text-muted)]">Watchlist Sync</span>
                  <span className="inline-flex items-center gap-1 text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    SQLite ({watchlistCount} symbols)
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[var(--ob-text-muted)]">Paper Options Ledger</span>
                  <span className="inline-flex items-center gap-1 text-emerald-400">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Server Persisted
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[var(--ob-text-muted)]">Alert Rules (In-App / Telegram / Webhook)</span>
                  <span className="inline-flex items-center gap-1 text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Unlocked Free
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleLogout()}
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-rose-500/50 bg-rose-500/15 px-4 py-2 font-mono text-xs font-bold text-rose-300 transition hover:bg-rose-500/25 disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{submitting ? 'Signing out...' : 'Sign Out'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-card)] p-1 font-mono text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  aria-pressed={mode === 'login'}
                  className={`rounded-md py-1.5 font-semibold transition ${
                    mode === 'login'
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : 'text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                  }}
                  aria-pressed={mode === 'register'}
                  className={`rounded-md py-1.5 font-semibold transition ${
                    mode === 'register'
                      ? 'bg-cyan-500/20 text-cyan-300'
                      : 'text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <p className="text-xs text-[var(--ob-text-muted)]">
                Sync your NSE F&amp;O watchlist, server-side paper options ledger, and zero-lookahead backtest runs across sessions.
              </p>

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 font-mono text-xs text-rose-400"
                >
                  {error}
                </div>
              )}

              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
                {mode === 'register' && (
                  <div>
                    <label
                      htmlFor="auth-name"
                      className="mb-1 block font-mono text-[11px] text-[var(--ob-text-muted)]"
                    >
                      Full Name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      required
                      minLength={2}
                      maxLength={60}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Sanket Kumar"
                      className="w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] px-3 py-2 font-mono text-xs text-[var(--ob-text)] placeholder-[var(--ob-text-subtle)] focus:border-cyan-500/50 focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="auth-email"
                    className="mb-1 block font-mono text-[11px] text-[var(--ob-text-muted)]"
                  >
                    Email Address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="trader@example.com"
                    className="w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] px-3 py-2 font-mono text-xs text-[var(--ob-text)] placeholder-[var(--ob-text-subtle)] focus:border-cyan-500/50 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="auth-password"
                    className="mb-1 block font-mono text-[11px] text-[var(--ob-text-muted)]"
                  >
                    Password (min 8 chars)
                  </label>
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] px-3 py-2 font-mono text-xs text-[var(--ob-text)] placeholder-[var(--ob-text-subtle)] focus:border-cyan-500/50 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg border border-emerald-500/50 bg-emerald-500/20 px-4 py-2 font-mono text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/30 disabled:opacity-50"
                >
                  {submitting
                    ? 'Please wait...'
                    : mode === 'login'
                      ? 'Sign In to OrderBlock'
                      : 'Create Free Account'}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

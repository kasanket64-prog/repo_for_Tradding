'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Bell,
  CheckCircle2,
  Pause,
  Play,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import type {
  AlertChannel,
  AlertDeliveryRecord,
  AlertEventKind,
  AlertRuleRecord,
  PublicUser,
} from '@/lib/db/repositories';
import type { Direction, Timeframe } from '@/lib/smc/types';

interface AlertsCenterProps {
  user: PublicUser | null;
  symbols: string[];
  timeframe: Timeframe;
  onOpenAuthModal: () => void;
}

interface AlertsPayload {
  authenticated: boolean;
  maxRules: number;
  rules: AlertRuleRecord[];
  deliveries: AlertDeliveryRecord[];
  telegramConfigured: boolean;
  liveWebhooksEnabled: boolean;
}

function formatTimeIst(ts: number | null): string {
  if (!ts) return 'Never';
  return `${new Date(ts).toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })} IST`;
}

export function AlertsCenter({
  user,
  symbols,
  timeframe: defaultTimeframe,
  onOpenAuthModal,
}: AlertsCenterProps) {
  const [rules, setRules] = useState<AlertRuleRecord[]>([]);
  const [deliveries, setDeliveries] = useState<AlertDeliveryRecord[]>([]);
  const [maxRules, setMaxRules] = useState(25);
  const [telegramConfigured, setTelegramConfigured] = useState(false);
  const [liveWebhooksEnabled, setLiveWebhooksEnabled] = useState(false);

  const [symbol, setSymbol] = useState<string>('ALL');
  const [timeframe, setTimeframe] = useState<Timeframe>(defaultTimeframe);
  const [eventKind, setEventKind] = useState<AlertEventKind>('ANY');
  const [direction, setDirection] = useState<'all' | Direction>('all');
  const [minStrength, setMinStrength] = useState<number>(60);
  const [channel, setChannel] = useState<AlertChannel>('in_app');
  const [destination, setDestination] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [testing, setTesting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchAlertsState = useCallback(async () => {
    try {
      const res = await fetch('/api/alerts/rules', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as AlertsPayload;
      setMaxRules(data.maxRules ?? 25);
      setRules(Array.isArray(data.rules) ? data.rules : []);
      setDeliveries(Array.isArray(data.deliveries) ? data.deliveries : []);
      setTelegramConfigured(Boolean(data.telegramConfigured));
      setLiveWebhooksEnabled(Boolean(data.liveWebhooksEnabled));
    } catch {
      // Ignore transient load error
    }
  }, []);

  useEffect(() => {
    void fetchAlertsState();
  }, [fetchAlertsState, user]);

  const handleCreateRule = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenAuthModal();
      return;
    }

    setSubmitting(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/alerts/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol,
          timeframe,
          eventKind,
          direction,
          minStrength,
          channel,
          destination: channel === 'in_app' ? 'In-App Feed' : destination,
        }),
      });
      const data = (await res.json()) as {
        rule?: AlertRuleRecord;
        rules?: AlertRuleRecord[];
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? 'Failed to save alert rule');
        return;
      }
      if (Array.isArray(data.rules)) {
        setRules(data.rules);
      }
      setDestination('');
      setStatusMessage(
        `Saved alert rule for ${data.rule?.symbol ?? symbol} (${data.rule?.channel ?? channel}).`,
      );
    } catch {
      setError('Network error while creating alert rule');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleRule = async (rule: AlertRuleRecord) => {
    if (!user) return;
    setError(null);
    const res = await fetch('/api/alerts/rules', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: rule.id, enabled: !rule.enabled }),
    });
    if (res.ok) {
      const data = (await res.json()) as { rule?: AlertRuleRecord };
      if (data.rule) {
        setRules((prev) => prev.map((r) => (r.id === rule.id ? data.rule! : r)));
      }
    }
  };

  const handleDeleteRule = async (ruleId: string) => {
    if (!user) return;
    setError(null);
    const res = await fetch(`/api/alerts/rules?id=${encodeURIComponent(ruleId)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      const data = (await res.json()) as { rules?: AlertRuleRecord[] };
      if (Array.isArray(data.rules)) {
        setRules(data.rules);
      }
    }
  };

  const handleRunTest = async (ruleId?: string) => {
    if (!user) {
      onOpenAuthModal();
      return;
    }

    setTesting(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/alerts/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          timeframe,
          ruleId,
          forceTest: true,
        }),
      });
      const data = (await res.json()) as {
        triggeredCount?: number;
        rules?: AlertRuleRecord[];
        deliveries?: AlertDeliveryRecord[];
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? 'Failed to evaluate alert rules');
        return;
      }
      if (Array.isArray(data.rules)) setRules(data.rules);
      if (Array.isArray(data.deliveries)) setDeliveries(data.deliveries);
      setStatusMessage(
        `Evaluated active rules — ${data.triggeredCount ?? 0} delivery log entries recorded.`,
      );
    } catch {
      setError('Network error while testing alert rules');
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ob-border)] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/15 text-emerald-400">
              <Bell className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-sans text-sm font-bold text-[var(--ob-text)]">
                Order Block Alert Rules &amp; Dispatch Center
              </h1>
              <p className="text-xs text-[var(--ob-text-muted)]">
                Configure real-time SMC OB Retest, Liquidity Sweep &amp; CHoCH alerts across In-App, Telegram &amp; HTTPS Webhooks
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
            <span className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 font-bold text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              FREE OPEN ACCESS · ALL CHANNELS UNLOCKED
            </span>
            <span className="rounded border border-[var(--ob-border)] bg-[var(--ob-card)] px-2 py-1 font-semibold text-[var(--ob-text-muted)]">
              Quota: {rules.length} / {maxRules} rules
            </span>
          </div>
        </div>

        {!user ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-4">
            <div>
              <h2 className="font-mono text-xs font-bold text-cyan-300">
                Sign in with a free account to save &amp; dispatch custom alerts
              </h2>
              <p className="mt-0.5 text-xs text-[var(--ob-text-muted)]">
                All 25 rule slots, Telegram Bot routing, and signed HTTPS Webhooks are unlocked free for every account.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/20 px-4 py-2 font-mono text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/30"
            >
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign In / Create Free Account</span>
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleCreateRule(e)} className="mt-3 space-y-3">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div>
                <label
                  htmlFor="alert-symbol"
                  className="mb-1 block font-mono text-[10px] uppercase text-[var(--ob-text-subtle)]"
                >
                  Symbol Scope
                </label>
                <select
                  id="alert-symbol"
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value)}
                  className="w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] px-2.5 py-1.5 font-mono text-xs text-[var(--ob-text)] focus:border-cyan-500/50 focus:outline-none"
                >
                  <option value="ALL">ALL (200 F&amp;O)</option>
                  {symbols.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="alert-tf"
                  className="mb-1 block font-mono text-[10px] uppercase text-[var(--ob-text-subtle)]"
                >
                  Timeframe
                </label>
                <select
                  id="alert-tf"
                  value={timeframe}
                  onChange={(e) => setTimeframe(e.target.value as Timeframe)}
                  className="w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] px-2.5 py-1.5 font-mono text-xs text-[var(--ob-text)] focus:border-cyan-500/50 focus:outline-none"
                >
                  {(['1m', '5m', '15m', '1h'] as const).map((tf) => (
                    <option key={tf} value={tf}>
                      {tf}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="alert-event"
                  className="mb-1 block font-mono text-[10px] uppercase text-[var(--ob-text-subtle)]"
                >
                  SMC Event
                </label>
                <select
                  id="alert-event"
                  value={eventKind}
                  onChange={(e) => setEventKind(e.target.value as AlertEventKind)}
                  className="w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] px-2.5 py-1.5 font-mono text-xs text-[var(--ob-text)] focus:border-cyan-500/50 focus:outline-none"
                >
                  <option value="ANY">Any SMC Setup</option>
                  <option value="OB_RETEST">OB Retest</option>
                  <option value="LIQUIDITY_SWEEP">Liquidity Sweep</option>
                  <option value="CHOCH">CHoCH Reversal</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="alert-dir"
                  className="mb-1 block font-mono text-[10px] uppercase text-[var(--ob-text-subtle)]"
                >
                  Direction
                </label>
                <select
                  id="alert-dir"
                  value={direction}
                  onChange={(e) =>
                    setDirection(
                      e.target.value === 'bullish' || e.target.value === 'bearish'
                        ? e.target.value
                        : 'all',
                    )
                  }
                  className="w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] px-2.5 py-1.5 font-mono text-xs text-[var(--ob-text)] focus:border-cyan-500/50 focus:outline-none"
                >
                  <option value="all">Both Directions</option>
                  <option value="bullish">Bullish Demand</option>
                  <option value="bearish">Bearish Supply</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="alert-strength"
                  className="mb-1 block font-mono text-[10px] uppercase text-[var(--ob-text-subtle)]"
                >
                  Min Strength
                </label>
                <input
                  id="alert-strength"
                  type="number"
                  min={40}
                  max={95}
                  value={minStrength}
                  onChange={(e) => setMinStrength(Number(e.target.value))}
                  className="w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] px-2.5 py-1.5 font-mono text-xs text-[var(--ob-text)] focus:border-cyan-500/50 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="alert-channel"
                  className="mb-1 block font-mono text-[10px] uppercase text-[var(--ob-text-subtle)]"
                >
                  Channel
                </label>
                <select
                  id="alert-channel"
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as AlertChannel)}
                  className="w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] px-2.5 py-1.5 font-mono text-xs text-[var(--ob-text)] focus:border-cyan-500/50 focus:outline-none"
                >
                  <option value="in_app">In-App Feed</option>
                  <option value="telegram">Telegram Bot</option>
                  <option value="webhook">HTTPS Webhook</option>
                </select>
              </div>
            </div>

            {channel !== 'in_app' && (
              <div className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-card)] p-3">
                <label
                  htmlFor="alert-destination"
                  className="mb-1 block font-mono text-[11px] font-semibold text-[var(--ob-text)]"
                >
                  {channel === 'telegram'
                    ? 'Telegram Numeric Chat ID (e.g. 123456789 or -100...)'
                    : 'Signed HTTPS Webhook URL (https://... — private/localhost IPs blocked)'}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="alert-destination"
                    type="text"
                    required
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    placeholder={
                      channel === 'telegram'
                        ? '123456789'
                        : 'https://hooks.example.com/orderblock'
                    }
                    className="min-w-[260px] flex-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] px-3 py-1.5 font-mono text-xs text-[var(--ob-text)] placeholder-[var(--ob-text-subtle)] focus:border-cyan-500/50 focus:outline-none"
                  />
                  <span className="font-mono text-[10px] text-amber-300">
                    {channel === 'telegram'
                      ? telegramConfigured
                        ? 'TELEGRAM_BOT_TOKEN configured (live send)'
                        : 'Dry-run preview mode until TELEGRAM_BOT_TOKEN is set'
                      : liveWebhooksEnabled
                        ? 'ORDERBLOCK_ENABLE_LIVE_WEBHOOKS=true (HMAC live send)'
                        : 'Dry-run preview mode (SSRF protected)'}
                  </span>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/20 px-3.5 py-1.5 font-mono text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/30 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{submitting ? 'Saving...' : 'Create Alert Rule'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleRunTest()}
                  disabled={testing || rules.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/50 bg-cyan-500/15 px-3.5 py-1.5 font-mono text-xs font-bold text-cyan-300 transition hover:bg-cyan-500/25 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{testing ? 'Evaluating...' : 'Evaluate & Test Rules Now'}</span>
                </button>
              </div>
            </div>
          </form>
        )}

        {error && (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 font-mono text-xs text-rose-400"
          >
            {error}
          </div>
        )}

        {statusMessage && (
          <div className="mt-3 flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 font-mono text-xs text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{statusMessage}</span>
          </div>
        )}
      </div>

      {/* Saved Rules Table */}
      <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)]">
        <div className="flex items-center justify-between border-b border-[var(--ob-border)] px-4 py-2.5 font-mono text-xs font-bold text-[var(--ob-text)]">
          <span>Active Alert Rules ({rules.length})</span>
        </div>

        <div className="max-h-60 overflow-auto">
          {rules.length === 0 ? (
            <div className="px-4 py-5 text-center font-mono text-xs text-[var(--ob-text-subtle)]">
              No alert rules saved yet. Create a rule above to start monitoring OB setups.
            </div>
          ) : (
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="border-b border-[var(--ob-border)] bg-[var(--ob-card)] text-[10px] uppercase text-[var(--ob-text-subtle)]">
                <tr>
                  <th className="px-3 py-1.5">Symbol</th>
                  <th className="px-3 py-1.5">TF</th>
                  <th className="px-3 py-1.5">Event / Dir</th>
                  <th className="px-3 py-1.5">Min Str</th>
                  <th className="px-3 py-1.5">Channel</th>
                  <th className="px-3 py-1.5">Last Trigger</th>
                  <th className="px-3 py-1.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ob-border)]/40">
                {rules.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-1.5 font-bold text-[var(--ob-text)]">{r.symbol}</td>
                    <td className="px-3 py-1.5 text-[var(--ob-text-muted)]">{r.timeframe}</td>
                    <td className="px-3 py-1.5 text-[var(--ob-text-muted)]">
                      {r.eventKind} · {r.direction.toUpperCase()}
                    </td>
                    <td className="px-3 py-1.5 tabular-nums">{r.minStrength}</td>
                    <td className="px-3 py-1.5">
                      <span className="rounded border border-[var(--ob-border)] bg-[var(--ob-card)] px-1.5 py-0.5 text-[10px] text-cyan-300">
                        {r.channel}
                      </span>
                      {r.destination && r.channel !== 'in_app' && (
                        <span className="ml-1.5 text-[10px] text-[var(--ob-text-subtle)]">
                          {r.destination}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-1.5 tabular-nums text-[var(--ob-text-subtle)]">
                      {formatTimeIst(r.lastTriggeredAt)}
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleRunTest(r.id)}
                          className="rounded border border-cyan-500/40 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold text-cyan-300 hover:bg-cyan-500/20"
                        >
                          Test
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleRule(r)}
                          aria-label={`${r.enabled ? 'Pause' : 'Enable'} rule ${r.symbol}`}
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-semibold ${
                            r.enabled
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                              : 'border-slate-600 bg-slate-800/60 text-slate-400'
                          }`}
                        >
                          {r.enabled ? (
                            <Pause className="h-2.5 w-2.5" aria-hidden="true" />
                          ) : (
                            <Play className="h-2.5 w-2.5" aria-hidden="true" />
                          )}
                          <span>{r.enabled ? 'Enabled' : 'Paused'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteRule(r.id)}
                          aria-label={`Delete alert rule ${r.symbol}`}
                          className="rounded border border-rose-500/40 bg-rose-500/10 p-1 text-rose-400 hover:bg-rose-500/20"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Delivery Audit Log */}
      <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)]">
        <div className="border-b border-[var(--ob-border)] px-4 py-2.5 font-mono text-xs font-bold text-[var(--ob-text)]">
          Delivery Audit Log ({deliveries.length})
        </div>
        <div className="max-h-64 overflow-auto">
          {deliveries.length === 0 ? (
            <div className="px-4 py-5 text-center font-mono text-xs text-[var(--ob-text-subtle)]">
              No deliveries recorded yet. Click &quot;Evaluate &amp; Test Rules Now&quot; to test dispatch.
            </div>
          ) : (
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="border-b border-[var(--ob-border)] bg-[var(--ob-card)] text-[10px] uppercase text-[var(--ob-text-subtle)]">
                <tr>
                  <th className="px-3 py-1.5">Time</th>
                  <th className="px-3 py-1.5">Symbol</th>
                  <th className="px-3 py-1.5">Event</th>
                  <th className="px-3 py-1.5">Channel</th>
                  <th className="px-3 py-1.5">Status</th>
                  <th className="px-3 py-1.5">Message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ob-border)]/40">
                {deliveries.map((d) => (
                  <tr key={d.id}>
                    <td className="whitespace-nowrap px-3 py-1.5 tabular-nums text-[var(--ob-text-subtle)]">
                      {formatTimeIst(d.createdAt)}
                    </td>
                    <td className="px-3 py-1.5 font-bold text-[var(--ob-text)]">{d.symbol}</td>
                    <td className="px-3 py-1.5 text-[var(--ob-text-muted)]">{d.eventKind}</td>
                    <td className="px-3 py-1.5 text-cyan-300">{d.channel}</td>
                    <td className="px-3 py-1.5">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          d.status === 'DELIVERED'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : d.status === 'SIMULATED_DRY_RUN'
                              ? 'bg-amber-500/15 text-amber-300'
                              : 'bg-rose-500/15 text-rose-400'
                        }`}
                      >
                        {d.status}
                      </span>
                    </td>
                    <td className="px-3 py-1.5 text-[var(--ob-text-muted)]">{d.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

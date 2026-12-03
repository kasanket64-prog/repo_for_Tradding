'use client';

import { useEffect, useState } from 'react';
import { Cable, CheckCircle2, Clock, ShieldCheck, X } from 'lucide-react';
import { BROKER_ADAPTER_BLUEPRINTS } from '@/lib/adapters/broker-stub';
import type { LiveFeedReadinessSummary } from '@/lib/adapters/live-registry';
import type { NseSessionStatus } from '@/lib/market/nse-hours';

interface BrokerModalProps {
  open: boolean;
  onClose: () => void;
}

interface MarketStatusPayload {
  nseSession: NseSessionStatus;
  readiness: LiveFeedReadinessSummary;
}

interface HealthPayload {
  status: string;
  accessMode: string;
  database: { engine: string; connected: boolean };
  scanner: { universeCount: number; scanCount: number; lastScanMs: number };
  alerts: { telegramBotConfigured: boolean; liveWebhooksEnabled: boolean };
}

export function BrokerModal({ open, onClose }: BrokerModalProps) {
  const [status, setStatus] = useState<MarketStatusPayload | null>(null);
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [copiedEnv, setCopiedEnv] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    Promise.all([
      fetch('/api/market-status', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/health', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([marketData, healthData]: [MarketStatusPayload | null, HealthPayload | null]) => {
        if (!cancelled) {
          if (marketData) setStatus(marketData);
          if (healthData) setHealth(healthData);
        }
      })
      .catch(() => {
        // Non-fatal readiness check fallback
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const handleCopyEnv = async () => {
    if (!status?.readiness.sampleEnvLocal) return;
    try {
      await navigator.clipboard.writeText(status.readiness.sampleEnvLocal);
      setCopiedEnv(true);
      setTimeout(() => setCopiedEnv(false), 2000);
    } catch {
      // Ignore clipboard rejection
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Live NSE data feed readiness and broker blueprints"
    >
      <div
        className="w-full max-w-4xl rounded-xl border border-[#243047] bg-[#0d121c] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#1c2536] px-4 py-3">
          <div className="flex items-center gap-2">
            <Cable className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-100">
              NSE Market Session &amp; Live Data-Feed Readiness
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-[#161f30] hover:text-slate-200"
            aria-label="Close broker architecture modal"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-[80vh] space-y-3.5 overflow-y-auto p-4 text-xs">
          {/* Live NSE IST Session & Active Mode Banner */}
          {status && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-[#1c2536] bg-[#070a10] p-3">
                <div className="flex items-center justify-between font-mono">
                  <span className="inline-flex items-center gap-1.5 text-[10px] uppercase text-slate-400">
                    <Clock className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                    NSE Session (IST)
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      status.nseSession.isLiveTradingHours
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : 'bg-slate-500/20 text-slate-300'
                    }`}
                  >
                    {status.nseSession.label}
                  </span>
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-slate-100">
                  {status.nseSession.istTimeLabel} ({status.nseSession.istDateIso})
                </div>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  {status.nseSession.nextEventNote}
                </p>
              </div>

              <div className="rounded-lg border border-[#1c2536] bg-[#070a10] p-3">
                <div className="flex items-center justify-between font-mono">
                  <span className="text-[10px] uppercase text-slate-400">
                    Server Feed Readiness
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                      status.readiness.activeFeedMode === 'broker'
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    MODE: {status.readiness.activeFeedMode}
                  </span>
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-slate-100">
                  {status.readiness.configuredProviders} / {status.readiness.providers.length}{' '}
                  Providers Configured
                </div>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Multi-user SaaS requires an NSE-authorized real-time vendor (TrueData / Global Datafeeds).
                </p>
              </div>
            </div>
          )}

          {/* System Health & Alert Integration Check */}
          {health && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#1c2536] bg-[#070a10] px-3 py-2 font-mono text-[11px]">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                    health.database.connected
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : 'bg-rose-500/20 text-rose-400'
                  }`}
                >
                  {health.database.connected ? 'DB OK' : 'DB ERR'} ({health.database.engine})
                </span>
                <span className="text-slate-300">
                  Scanner: {health.scanner.universeCount} F&amp;O · {health.scanner.lastScanMs.toFixed(1)}ms (#{health.scanner.scanCount})
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                    health.alerts.telegramBotConfigured
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : 'bg-amber-500/15 text-amber-300'
                  }`}
                >
                  TELEGRAM: {health.alerts.telegramBotConfigured ? 'LIVE' : 'DRY-RUN'}
                </span>
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-400">
                  {health.accessMode}
                </span>
              </div>
            </div>
          )}

          {/* Server Env Provider Status Table */}
          {status && (
            <div className="rounded-lg border border-[#1c2536] bg-[#070a10] p-3">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="font-mono text-xs font-bold text-slate-200">
                  Environment Credential Check (Secrets Never Exposed)
                </h3>
                <button
                  type="button"
                  onClick={() => void handleCopyEnv()}
                  className="rounded border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-cyan-300 hover:bg-cyan-500/25"
                >
                  {copiedEnv ? 'Copied .env.local template' : 'Copy .env.local Template'}
                </button>
              </div>

              <div className="space-y-1.5">
                {status.readiness.providers.map((prov) => (
                  <div
                    key={prov.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#161f30] bg-[#0a0f18] px-2.5 py-1.5"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2 font-mono">
                        <span className="font-bold text-slate-100">{prov.name}</span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] text-cyan-300">
                          {prov.category}
                        </span>
                        {prov.supportsOptionChain && (
                          <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[9px] text-emerald-400">
                            OPTION CHAIN
                          </span>
                        )}
                        {prov.staticIpRequiredForOrders && (
                          <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[9px] text-amber-300">
                            STATIC IP FOR ORDERS
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">{prov.notes}</p>
                    </div>

                    <div className="flex items-center gap-2 font-mono text-[10px]">
                      <span className="text-slate-500">
                        {prov.requiredEnvVars.join(' + ')}
                      </span>
                      {prov.configured ? (
                        <span className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-bold text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          CONFIGURED
                        </span>
                      ) : (
                        <span className="rounded border border-slate-700 bg-slate-800/70 px-2 py-0.5 font-bold text-slate-400">
                          MISSING ENV
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-start gap-2.5 rounded border border-emerald-500/30 bg-emerald-500/10 p-3 text-slate-200">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
            <div>
              <p className="font-medium text-emerald-300">
                Zero-Refactor Adapter Boundary (src/lib/adapters/types.ts &amp; dhanhq.ts)
              </p>
              <p className="mt-0.5 text-slate-300">
                The SMC detector, strength scoring, SSE broadcast, and Lightweight Charts overlay depend solely on{' '}
                <code className="rounded bg-[#070a10] px-1 py-0.5 font-mono text-[11px] text-cyan-300">
                  MarketDataAdapter
                </code>
                . Swap <code className="font-mono text-cyan-300">SimulatedNseFnoAdapter</code> for{' '}
                <code className="font-mono text-cyan-300">DhanHqAdapter</code> or an authorized NSE vendor feed once credentials are set.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {BROKER_ADAPTER_BLUEPRINTS.map((bp) => (
              <div
                key={bp.id}
                className="flex flex-col justify-between rounded border border-[#1c2536] bg-[#070a10] p-3"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-slate-100">{bp.broker}</h3>
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                      {bp.id}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-cyan-300">{bp.transport}</p>
                  <p className="mt-1 text-[11px] text-slate-400">{bp.rateLimitNote}</p>

                  <div className="mt-2 flex flex-wrap gap-1">
                    {bp.envVars.map((envName) => (
                      <code
                        key={envName}
                        className="rounded border border-[#1f293b] bg-[#0d121c] px-1.5 py-0.5 font-mono text-[10px] text-emerald-300"
                      >
                        {envName}
                      </code>
                    ))}
                  </div>
                </div>

                <pre className="mt-2.5 overflow-x-auto rounded border border-[#151e2e] bg-[#0a0f18] p-2 font-mono text-[10px] leading-relaxed text-slate-300">
                  {bp.sampleSnippet}
                </pre>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

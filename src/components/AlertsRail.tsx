'use client';

import { BellRing } from 'lucide-react';
import { getFeedStatus } from '@/lib/market/feed-status';
import type { ScanMeta, ScannerAlert } from '@/lib/smc/types';

interface AlertsRailProps {
  alerts: ScannerAlert[];
  scanMeta: ScanMeta | null;
  sseConnected: boolean;
  onSelectSymbol: (symbol: string) => void;
}

export function AlertsRail({
  alerts,
  scanMeta,
  sseConnected,
  onSelectSymbol,
}: AlertsRailProps) {
  const status = getFeedStatus(scanMeta, sseConnected);

  return (
    <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ob-border)] px-3.5 py-2">
        <div className="flex items-center gap-2">
          <BellRing className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--ob-text)]">
            {status.alertsHeading}
          </h3>
          <span
            className={`rounded border px-1.5 py-0.2 font-mono text-[9px] font-bold ${
              status.isSimulated
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
            }`}
          >
            {status.sourceBadge}
          </span>
        </div>
        <span className="font-mono text-[10px] text-[var(--ob-text-subtle)]">
          {alerts.length} recent events · Click to inspect
        </span>
      </div>

      {alerts.length === 0 ? (
        <div className="px-3 py-5 text-center font-mono text-xs text-[var(--ob-text-muted)]">
          Waiting for OB retests, liquidity sweeps, or CHoCH breaks...
        </div>
      ) : (
        <div className="grid max-h-44 grid-cols-1 gap-px overflow-y-auto bg-[var(--ob-border)]/40 md:grid-cols-2 xl:grid-cols-4">
          {alerts.slice(0, 12).map((al) => {
            const badgeStyle =
              al.kind === 'OB_RETEST'
                ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-400'
                : al.kind === 'LIQUIDITY_SWEEP'
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-400'
                  : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400';

            const timeLabel = new Date(al.timestamp).toLocaleTimeString('en-IN', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
              hour12: false,
            });

            return (
              <button
                key={al.id}
                type="button"
                onClick={() => onSelectSymbol(al.symbol)}
                className="flex items-start justify-between gap-2 bg-[var(--ob-panel)] px-3 py-2 text-left transition hover:bg-[var(--ob-card)]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded border px-1 py-0.2 font-mono text-[9px] font-semibold ${badgeStyle}`}
                    >
                      {al.kind === 'OB_RETEST'
                        ? 'RETEST'
                        : al.kind === 'LIQUIDITY_SWEEP'
                          ? 'SWEEP'
                          : 'CHoCH'}
                    </span>
                    <span className="font-mono text-xs font-bold text-[var(--ob-text)]">
                      {al.symbol}
                    </span>
                    <span
                      className={`font-mono text-[10px] font-semibold ${
                        al.direction === 'bullish'
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                      }`}
                    >
                      {al.direction.toUpperCase()}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-[var(--ob-text-muted)]">
                    {al.message}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-[10px] tabular-nums text-[var(--ob-text-subtle)]">
                  {timeLabel}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

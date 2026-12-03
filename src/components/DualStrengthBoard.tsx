'use client';

import { ArrowDownRight, ArrowUpRight, Search, X } from 'lucide-react';
import { getFeedStatus } from '@/lib/market/feed-status';
import type { BoardRow, ScanMeta, SectorSummary } from '@/lib/smc/types';

interface DualStrengthBoardProps {
  rows: BoardRow[];
  sectors: SectorSummary[];
  selectedSector: string;
  onSelectSector: (sector: string) => void;
  search: string;
  onSearchChange: (val: string) => void;
  scanMeta: ScanMeta | null;
  sseConnected: boolean;
  onSelectSymbol: (symbol: string) => void;
}

function StrengthColumn({
  title,
  direction,
  items,
  onSelectSymbol,
}: {
  title: string;
  direction: 'bullish' | 'bearish';
  items: BoardRow[];
  onSelectSymbol: (symbol: string) => void;
}) {
  const isBull = direction === 'bullish';

  return (
    <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)] p-3.5">
      <div className="mb-3 flex items-center justify-between border-b border-[var(--ob-border)] pb-2.5">
        <div className="flex items-center gap-2">
          <span
            className={`flex h-6 w-6 items-center justify-center rounded-md ${
              isBull
                ? 'bg-emerald-500/15 text-emerald-400'
                : 'bg-rose-500/15 text-rose-400'
            }`}
          >
            {isBull ? (
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ArrowDownRight className="h-4 w-4" aria-hidden="true" />
            )}
          </span>
          <h3 className="text-sm font-bold text-[var(--ob-text)]">{title}</h3>
        </div>
        <span className="font-mono text-[11px] text-[var(--ob-text-subtle)]">
          Top {items.length} Ranked
        </span>
      </div>

      <div className="space-y-2">
        {items.length === 0 ? (
          <div className="py-8 text-center font-mono text-xs text-[var(--ob-text-muted)]">
            No {direction} contracts match filters.
          </div>
        ) : (
          items.map((row, idx) => {
            const rank = idx + 1;
            const rankStr = String(rank).padStart(2, '0');
            const isFirst = rank === 1;
            const chgPos = row.changePct >= 0;

            return (
              <div key={row.symbol} className="flex items-center gap-2.5">
                <span
                  className={`w-6 shrink-0 text-right font-mono text-xs font-bold tabular-nums ${
                    isFirst
                      ? isBull
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                      : 'text-[var(--ob-text-subtle)]'
                  }`}
                >
                  {rankStr}
                </span>

                <button
                  type="button"
                  onClick={() => onSelectSymbol(row.symbol)}
                  className={`flex flex-1 items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition hover:-translate-y-0.5 ${
                    isFirst
                      ? isBull
                        ? 'border-emerald-500/60 bg-[var(--ob-bull-bg)] glow-bull'
                        : 'border-rose-500/60 bg-[var(--ob-bear-bg)] glow-bear'
                      : 'border-[var(--ob-border)] bg-[var(--ob-card)] hover:border-slate-500'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[var(--ob-text)]">
                        {row.symbol}
                      </span>
                      <span className="truncate font-mono text-[10px] text-[var(--ob-text-subtle)]">
                        {row.sector}
                      </span>
                      {row.primaryOb?.status === 'retesting' && (
                        <span className="rounded bg-cyan-500/20 px-1.5 py-0.2 font-mono text-[9px] font-semibold text-cyan-300">
                          RETEST
                        </span>
                      )}
                      {row.recentSweep && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.2 font-mono text-[9px] font-semibold text-amber-400">
                          SWEEP
                        </span>
                      )}
                    </div>

                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800/60">
                        <div
                          className={`h-full rounded-full transition-all ${
                            isBull
                              ? 'bg-gradient-to-r from-emerald-500 to-teal-300'
                              : 'bg-gradient-to-r from-rose-500 to-orange-400'
                          }`}
                          style={{ width: `${row.strengthScore}%` }}
                        />
                      </div>
                      <span className="w-7 text-right font-mono text-[11px] font-bold tabular-nums text-[var(--ob-text-muted)]">
                        {row.strengthScore}
                      </span>
                    </div>
                  </div>

                  <div className="shrink-0 text-right font-mono">
                    <div className="text-xs font-semibold tabular-nums text-[var(--ob-text)]">
                      ₹{row.ltp.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                    <div
                      className={`text-[11px] font-semibold tabular-nums ${
                        chgPos ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {chgPos ? '+' : ''}
                      {row.changePct.toFixed(2)}%
                    </div>
                  </div>
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export function DualStrengthBoard({
  rows,
  sectors,
  selectedSector,
  onSelectSector,
  search,
  onSearchChange,
  scanMeta,
  sseConnected,
  onSelectSymbol,
}: DualStrengthBoardProps) {
  const q = search.trim().toLowerCase();

  const filtered = rows.filter((r) => {
    if (q) {
      const hit =
        r.symbol.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        r.sector.toLowerCase().includes(q);
      if (!hit) return false;
    }
    if (selectedSector !== 'ALL' && r.sector !== selectedSector) {
      return false;
    }
    return true;
  });

  const topBullish = filtered
    .filter((r) => r.direction === 'bullish')
    .slice(0, 20);
  const topBearish = filtered
    .filter((r) => r.direction === 'bearish')
    .slice(0, 20);

  const status = getFeedStatus(scanMeta, sseConnected);
  const badgeCls =
    status.state === 'disconnected' || status.state === 'stale'
      ? 'border-rose-500/40 bg-rose-500/10 text-rose-400'
      : status.isSimulated
        ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
        : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400';

  const dotCls =
    status.state === 'connected'
      ? status.isSimulated
        ? 'animate-pulse bg-amber-400'
        : 'animate-pulse bg-emerald-400'
      : status.state === 'paused'
        ? 'bg-slate-400'
        : 'bg-rose-400';

  return (
    <div className="space-y-4">
      {/* Status & Filter Bar */}
      <div className="overflow-hidden rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)]">
        {status.state === 'connected' && (
          <div className="relative h-[2px] w-full overflow-hidden bg-[var(--ob-border)]/40">
            <div className="ob-refresh-bar h-full w-1/3 bg-gradient-to-r from-emerald-400 via-cyan-400 to-rose-400" />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 p-3">
          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${badgeCls}`}
            >
              <span className={`h-2 w-2 rounded-full ${dotCls}`} />
              <span>
                {status.sourceBadge} · {status.stateLabel} · {status.lastUpdatedLabel} IST
              </span>
            </span>
            <span className="font-mono text-xs text-[var(--ob-text-muted)]">
              Intraday Strength Board — Top 20 Bullish vs Top 20 Bearish
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Search
                className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--ob-text-subtle)]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                aria-label="Search symbol or sector"
                placeholder="Search symbol..."
                className="w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] py-1.5 pl-8 pr-7 font-mono text-xs text-[var(--ob-text)] placeholder-[var(--ob-text-subtle)] focus:border-cyan-500/50 focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-2 text-[var(--ob-text-subtle)] hover:text-[var(--ob-text)]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <select
              value={selectedSector}
              onChange={(e) => onSelectSector(e.target.value)}
              aria-label="Filter strength board by sector"
              className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] px-2.5 py-1.5 font-mono text-xs text-[var(--ob-text)] focus:border-cyan-500/50 focus:outline-none"
            >
              <option value="ALL">All Sectors</option>
              {sectors.map((s) => (
                <option key={s.sector} value={s.sector}>
                  {s.sector}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Dual Side-by-Side Columns */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <StrengthColumn
          title="Bullish Strength"
          direction="bullish"
          items={topBullish}
          onSelectSymbol={onSelectSymbol}
        />
        <StrengthColumn
          title="Bearish Strength"
          direction="bearish"
          items={topBearish}
          onSelectSymbol={onSelectSymbol}
        />
      </div>
    </div>
  );
}

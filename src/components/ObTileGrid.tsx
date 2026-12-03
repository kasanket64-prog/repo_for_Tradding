'use client';

import { ArrowDownRight, ArrowUpRight, Search, Star, X } from 'lucide-react';
import type { BoardRow, SectorSummary } from '@/lib/smc/types';

export type TileSignalFilter = 'all' | 'retest' | 'sweep' | 'fvg';

interface ObTileGridProps {
  rows: BoardRow[];
  sectors: SectorSummary[];
  selectedSector: string;
  onSelectSector: (sector: string) => void;
  search: string;
  onSearchChange: (val: string) => void;
  signalFilter: TileSignalFilter;
  onSignalChange: (val: TileSignalFilter) => void;
  tileLimit: number;
  onTileLimitChange: (limit: number) => void;
  watchlistSymbols?: Set<string>;
  watchlistOnly?: boolean;
  onToggleWatchlistOnly?: () => void;
  onSelectSymbol: (symbol: string) => void;
}

function ObHeatmapTile({
  row,
  rank,
  starred = false,
  onClick,
}: {
  row: BoardRow;
  rank: number;
  starred?: boolean;
  onClick: () => void;
}) {
  const isBull = row.direction === 'bullish';
  const isTopPick = rank <= 3;
  const monogram = row.symbol.slice(0, 2);
  const rankStr = String(rank).padStart(2, '0');
  const chgPos = row.changePct >= 0;

  const cardBg = isBull
    ? 'bg-[var(--ob-bull-bg)] border-emerald-500/30 hover:border-emerald-400/70'
    : 'bg-[var(--ob-bear-bg)] border-rose-500/30 hover:border-rose-400/70';

  const glowCls = isTopPick ? (isBull ? 'glow-bull' : 'glow-bear') : '';

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group relative flex flex-col justify-between overflow-hidden rounded-xl border p-3 text-left transition duration-150 hover:-translate-y-0.5 ${cardBg} ${glowCls}`}
    >
      {/* Subtle corner reticles for Top #1 - #3 picks */}
      {isTopPick && (
        <>
          <span
            className={`pointer-events-none absolute left-1.5 top-1.5 h-2 w-2 border-l-2 border-t-2 ${
              isBull ? 'border-emerald-400/80' : 'border-rose-400/80'
            }`}
          />
          <span
            className={`pointer-events-none absolute right-1.5 top-1.5 h-2 w-2 border-r-2 border-t-2 ${
              isBull ? 'border-emerald-400/80' : 'border-rose-400/80'
            }`}
          />
          <span
            className={`pointer-events-none absolute bottom-1.5 left-1.5 h-2 w-2 border-b-2 border-l-2 ${
              isBull ? 'border-emerald-400/80' : 'border-rose-400/80'
            }`}
          />
          <span
            className={`pointer-events-none absolute bottom-1.5 right-1.5 h-2 w-2 border-b-2 border-r-2 ${
              isBull ? 'border-emerald-400/80' : 'border-rose-400/80'
            }`}
          />
        </>
      )}

      {/* Header Row */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <div
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border font-mono text-[10px] font-bold ${
              isBull
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                : 'border-rose-500/40 bg-rose-500/15 text-rose-400'
            }`}
          >
            {monogram}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate font-mono text-xs font-bold text-[var(--ob-text)]">
                {row.symbol}
              </span>
              {starred && (
                <Star
                  className="h-3 w-3 shrink-0 fill-amber-400 text-amber-400"
                  aria-label="Starred in watchlist"
                />
              )}
              {row.isCustomCsv && (
                <span className="rounded bg-amber-500/20 px-1 font-mono text-[9px] font-semibold text-amber-400">
                  CSV
                </span>
              )}
            </div>
            <div
              className={`font-mono text-[11px] font-semibold tabular-nums ${
                chgPos ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {chgPos ? '+' : ''}
              {row.changePct.toFixed(2)}%
            </div>
          </div>
        </div>

        <div className="flex flex-col items-end gap-1">
          <span
            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
              isBull
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-400'
                : 'border-rose-500/35 bg-rose-500/10 text-rose-400'
            }`}
          >
            {rankStr}
          </span>
          {/* 5-dot conviction meter */}
          <div className="flex items-center gap-0.5" title={`Score ${row.strengthScore}/100`}>
            {[1, 2, 3, 4, 5].map((dot) => (
              <span
                key={dot}
                className={`h-1.5 w-1.5 rounded-full ${
                  dot <= row.convictionDots
                    ? isBull
                      ? 'bg-emerald-400'
                      : 'bg-rose-400'
                    : 'bg-slate-600/40'
                }`}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Center: 16 Horizontal Volume/OB Profile Bars + Floating LTP Tag */}
      <div className="relative my-3 flex h-[86px] flex-col-reverse justify-between py-0.5">
        {row.profile.map((bar, idx) => {
          const widthPct = Math.round(bar.normVol * 100);
          const barColor = bar.isOb
            ? isBull
              ? 'bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.55)]'
              : 'bg-rose-400 shadow-[0_0_8px_rgba(244,63,94,0.55)]'
            : isBull
              ? 'bg-emerald-500/25 group-hover:bg-emerald-500/35'
              : 'bg-rose-500/25 group-hover:bg-rose-500/35';

          return (
            <div key={idx} className="flex h-[3px] w-full items-center">
              <div
                className={`h-full rounded-r-sm transition-all ${barColor}`}
                style={{ width: `${widthPct}%` }}
              />
            </div>
          );
        })}

        {/* Floating High-Contrast LTP Price Tag */}
        <div
          className="pointer-events-none absolute right-0 flex items-center"
          style={{
            bottom: `${row.pricePositionPct}%`,
            transform: 'translateY(50%)',
          }}
        >
          <span
            className={`mr-1 h-px w-4 ${
              isBull ? 'bg-emerald-300/80' : 'bg-rose-300/80'
            }`}
          />
          <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-slate-950 shadow-md">
            ₹{row.ltp.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        </div>
      </div>

      {/* Footer Micro-Stats */}
      <div className="flex items-center justify-between gap-1 border-t border-[var(--ob-border)]/70 pt-2 font-mono text-[10px]">
        <div className="flex items-center gap-1">
          {row.primaryOb ? (
            <span
              className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                row.primaryOb.status === 'retesting'
                  ? 'bg-cyan-500/20 text-cyan-300'
                  : isBull
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : 'bg-rose-500/15 text-rose-400'
              }`}
            >
              {row.primaryOb.status === 'retesting' ? 'RETESTING' : 'FRESH OB'}
            </span>
          ) : (
            <span className="text-[var(--ob-text-subtle)]">TREND</span>
          )}
          {row.recentSweep && (
            <span className="rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-semibold text-amber-400">
              SWEEP
            </span>
          )}
        </div>

        <span className="tabular-nums text-[var(--ob-text-muted)]">
          R:R 1:{row.riskReward.toFixed(1)}
        </span>
      </div>
    </button>
  );
}

export function ObTileGrid({
  rows,
  sectors,
  selectedSector,
  onSelectSector,
  search,
  onSearchChange,
  signalFilter,
  onSignalChange,
  tileLimit,
  onTileLimitChange,
  watchlistSymbols,
  watchlistOnly = false,
  onToggleWatchlistOnly,
  onSelectSymbol,
}: ObTileGridProps) {
  const q = search.trim().toLowerCase();

  const filtered = rows.filter((r) => {
    if (watchlistOnly && watchlistSymbols && !watchlistSymbols.has(r.symbol)) {
      return false;
    }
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
    if (signalFilter === 'retest' && r.primaryOb?.status !== 'retesting') {
      return false;
    }
    if (signalFilter === 'sweep' && !r.recentSweep) {
      return false;
    }
    if (signalFilter === 'fvg' && !r.primaryOb?.hasFvg) {
      return false;
    }
    return true;
  });

  const bullishRows = filtered
    .filter((r) => r.direction === 'bullish')
    .slice(0, tileLimit);
  const bearishRows = filtered
    .filter((r) => r.direction === 'bearish')
    .slice(0, tileLimit);

  return (
    <div className="space-y-5">
      {/* Compact Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)] p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64 max-w-full">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--ob-text-subtle)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              aria-label="Filter by ticker or sector"
              placeholder="Filter ticker or sector..."
              className="w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] py-1.5 pl-8 pr-7 font-mono text-xs text-[var(--ob-text)] placeholder-[var(--ob-text-subtle)] focus:border-emerald-500/50 focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-2 top-2 text-[var(--ob-text-subtle)] hover:text-[var(--ob-text)]"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <select
            value={selectedSector}
            onChange={(e) => onSelectSector(e.target.value)}
            aria-label="Filter by sector"
            className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] px-2.5 py-1.5 font-mono text-xs text-[var(--ob-text)] focus:border-emerald-500/50 focus:outline-none"
          >
            <option value="ALL">All Sectors (200)</option>
            {sectors.map((s) => (
              <option key={s.sector} value={s.sector}>
                {s.sector} ({s.stockCount})
              </option>
            ))}
          </select>

          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                ['all', 'All Setups'],
                ['retest', 'Retesting OB'],
                ['sweep', 'Fresh Sweep'],
                ['fvg', 'FVG Confluence'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => onSignalChange(id)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                  signalFilter === id
                    ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
                    : 'border-[var(--ob-border)] bg-[var(--ob-bg)] text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]'
                }`}
              >
                {label}
              </button>
            ))}

            {onToggleWatchlistOnly && (
              <button
                type="button"
                onClick={onToggleWatchlistOnly}
                aria-pressed={watchlistOnly}
                aria-label="Filter tiles to saved watchlist symbols only"
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                  watchlistOnly
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                    : 'border-[var(--ob-border)] bg-[var(--ob-bg)] text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]'
                }`}
              >
                <Star
                  className={`h-3 w-3 ${watchlistOnly ? 'fill-amber-400 text-amber-400' : ''}`}
                  aria-hidden="true"
                />
                <span>Watchlist ({watchlistSymbols?.size ?? 0})</span>
              </button>
            )}
          </div>
        </div>

        {/* Count Selector */}
        <div className="flex items-center gap-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] p-0.5 font-mono text-[11px]">
          {[12, 24, 48].map((count) => (
            <button
              key={count}
              type="button"
              onClick={() => onTileLimitChange(count)}
              className={`rounded-md px-2 py-1 transition ${
                tileLimit === count
                  ? 'bg-emerald-500/20 font-semibold text-emerald-400'
                  : 'text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]'
              }`}
            >
              Top {count}
            </button>
          ))}
        </div>
      </div>

      {/* Bullish Order Blocks Section */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-emerald-500/15 text-emerald-400">
              <ArrowUpRight className="h-4 w-4" />
            </span>
            <h2 className="text-sm font-bold tracking-tight text-[var(--ob-text)]">
              Bullish Order Blocks
            </h2>
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-emerald-400">
              {bullishRows.length} active
            </span>
          </div>
          <span className="font-mono text-[11px] text-[var(--ob-text-subtle)]">
            Click any tile to inspect Order Block &amp; Liquidity chart
          </span>
        </div>

        {bullishRows.length === 0 ? (
          <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)] p-8 text-center font-mono text-xs text-[var(--ob-text-muted)]">
            No bullish setups match your active filters.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6">
            {bullishRows.map((row, idx) => (
              <ObHeatmapTile
                key={row.symbol}
                row={row}
                rank={idx + 1}
                starred={watchlistSymbols?.has(row.symbol)}
                onClick={() => onSelectSymbol(row.symbol)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Bearish Order Blocks Section */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-rose-500/15 text-rose-400">
              <ArrowDownRight className="h-4 w-4" />
            </span>
            <h2 className="text-sm font-bold tracking-tight text-[var(--ob-text)]">
              Bearish Order Blocks
            </h2>
            <span className="rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-rose-400">
              {bearishRows.length} active
            </span>
          </div>
        </div>

        {bearishRows.length === 0 ? (
          <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)] p-8 text-center font-mono text-xs text-[var(--ob-text-muted)]">
            No bearish setups match your active filters.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6">
            {bearishRows.map((row, idx) => (
              <ObHeatmapTile
                key={row.symbol}
                row={row}
                rank={idx + 1}
                starred={watchlistSymbols?.has(row.symbol)}
                onClick={() => onSelectSymbol(row.symbol)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

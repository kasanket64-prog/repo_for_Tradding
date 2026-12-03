'use client';

import { ArrowDown, ArrowUp, Search, X } from 'lucide-react';
import type { BoardRow, Direction } from '@/lib/smc/types';

export type SignalFilter = 'all' | 'retest' | 'sweep' | 'fvg' | 'structure';
export type SortField = 'strength' | 'distance' | 'rvol' | 'change';

interface StrengthBoardProps {
  rows: BoardRow[];
  totalCount: number;
  selectedSymbol: string;
  onSelectSymbol: (symbol: string) => void;
  search: string;
  onSearchChange: (val: string) => void;
  directionFilter: 'all' | Direction;
  onDirectionChange: (val: 'all' | Direction) => void;
  signalFilter: SignalFilter;
  onSignalChange: (val: SignalFilter) => void;
  sortBy: SortField;
  sortDir: 'asc' | 'desc';
  onSortChange: (field: SortField) => void;
  loading: boolean;
}

function Sparkline({
  values,
  positive,
}: {
  values: number[];
  positive: boolean;
}) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(max - min, 1e-6);
  const w = 54;
  const h = 18;
  const pts = values
    .map((v, idx) => {
      const x = (idx / (values.length - 1)) * w;
      const y = h - ((v - min) / span) * (h - 2) - 1;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      className="shrink-0"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={positive ? '#10b981' : '#f43f5e'}
        strokeWidth="1.5"
        points={pts}
      />
    </svg>
  );
}

const SIGNAL_PILLS: Array<{ id: SignalFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'retest', label: 'Retesting OB' },
  { id: 'sweep', label: 'Liquidity Sweep' },
  { id: 'fvg', label: 'FVG' },
  { id: 'structure', label: 'CHoCH/BOS' },
];

export function StrengthBoard({
  rows,
  totalCount,
  selectedSymbol,
  onSelectSymbol,
  search,
  onSearchChange,
  directionFilter,
  onDirectionChange,
  signalFilter,
  onSignalChange,
  sortBy,
  sortDir,
  onSortChange,
  loading,
}: StrengthBoardProps) {
  const renderSortIcon = (field: SortField) => {
    if (sortBy !== field) return null;
    return sortDir === 'desc' ? (
      <ArrowDown className="inline h-3 w-3 text-cyan-400" />
    ) : (
      <ArrowUp className="inline h-3 w-3 text-cyan-400" />
    );
  };

  return (
    <div className="flex h-full flex-col rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)]">
      {/* Board Header & Controls */}
      <div className="border-b border-[var(--ob-border)] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ob-text)]">
              All 200 NSE F&amp;O Contracts
            </h2>
            <span className="rounded bg-[var(--ob-pill-bg)] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[var(--ob-text-muted)]">
              {rows.length} / {totalCount}
            </span>
          </div>

          {/* Direction Tabs */}
          <div className="flex items-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] p-0.5 text-xs">
            {(['all', 'bullish', 'bearish'] as const).map((dir) => {
              const active = directionFilter === dir;
              const activeClass =
                dir === 'bullish'
                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                  : dir === 'bearish'
                    ? 'bg-rose-500/20 text-rose-400 border-rose-500/40'
                    : 'bg-slate-600/30 text-[var(--ob-text)] border-slate-500/40';
              return (
                <button
                  key={dir}
                  type="button"
                  onClick={() => onDirectionChange(dir)}
                  className={`rounded border px-2 py-0.5 capitalize transition ${
                    active
                      ? activeClass
                      : 'border-transparent text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]'
                  }`}
                >
                  {dir}
                </button>
              );
            })}
          </div>
        </div>

        {/* Search + Signal Filters */}
        <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--ob-text-subtle)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              aria-label="Filter all 200 contracts by ticker or sector"
              placeholder="Search ticker or sector (e.g. RELIANCE, Banking)..."
              className="w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] py-1.5 pl-8 pr-7 font-mono text-xs text-[var(--ob-text)] placeholder-[var(--ob-text-subtle)] focus:border-cyan-500/50 focus:outline-none"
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

          <div className="flex flex-wrap items-center gap-1">
            {SIGNAL_PILLS.map((pill) => {
              const active = signalFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => onSignalChange(pill.id)}
                  className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                    active
                      ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-400'
                      : 'border-[var(--ob-border)] bg-[var(--ob-bg)] text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 border-b border-[var(--ob-border)] bg-[var(--ob-card)] font-mono text-[10px] uppercase tracking-wider text-[var(--ob-text-subtle)]">
            <tr>
              <th className="px-2.5 py-2">#</th>
              <th className="px-2.5 py-2">Contract</th>
              <th className="px-2.5 py-2 text-right">
                <button
                  type="button"
                  onClick={() => onSortChange('change')}
                  className="hover:text-slate-200"
                >
                  LTP / Chg {renderSortIcon('change')}
                </button>
              </th>
              <th className="px-2.5 py-2">
                <button
                  type="button"
                  onClick={() => onSortChange('strength')}
                  className="hover:text-slate-200"
                >
                  Score {renderSortIcon('strength')}
                </button>
              </th>
              <th className="px-2.5 py-2">
                <button
                  type="button"
                  onClick={() => onSortChange('distance')}
                  className="hover:text-slate-200"
                >
                  Nearest OB {renderSortIcon('distance')}
                </button>
              </th>
              <th className="px-2.5 py-2">Liquidity</th>
              <th className="px-2.5 py-2 text-right">
                <button
                  type="button"
                  onClick={() => onSortChange('rvol')}
                  className="hover:text-slate-200"
                >
                  RVOL {renderSortIcon('rvol')}
                </button>
              </th>
              <th className="px-2.5 py-2">Confluence</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--ob-border)]/50">
            {loading && rows.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-10 text-center font-mono text-xs text-[var(--ob-text-muted)]"
                >
                  Scanning 200 NSE F&amp;O contracts...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-10 text-center font-mono text-xs text-[var(--ob-text-muted)]"
                >
                  No contracts match the active filters.
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => {
                const selected = row.symbol === selectedSymbol;
                const isBull = row.direction === 'bullish';
                const chgPos = row.changePct >= 0;
                const ob = row.primaryOb;
                const liq = row.nearestLiquidity;

                return (
                  <tr
                    key={row.symbol}
                    onClick={() => onSelectSymbol(row.symbol)}
                    className={`cursor-pointer transition ${
                      selected
                        ? 'bg-cyan-500/10 ring-1 ring-inset ring-cyan-500/40'
                        : 'hover:bg-[var(--ob-card)]'
                    }`}
                  >
                    <td className="px-2.5 py-2 font-mono text-[11px] tabular-nums text-[var(--ob-text-subtle)]">
                      {idx + 1}
                    </td>

                    <td className="px-2.5 py-2">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`h-2 w-1 rounded-full ${
                            isBull ? 'bg-emerald-400' : 'bg-rose-400'
                          }`}
                        />
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-semibold text-[var(--ob-text)]">
                              {row.symbol}
                            </span>
                            {row.isCustomCsv && (
                              <span className="rounded bg-amber-500/15 px-1 py-0.2 font-mono text-[9px] text-amber-400 border border-amber-500/30">
                                CSV
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-[var(--ob-text-subtle)]">
                            {row.sector} · Lot {row.lotSize}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="px-2.5 py-2 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Sparkline values={row.sparkline} positive={chgPos} />
                        <div>
                          <div className="font-mono font-medium tabular-nums text-[var(--ob-text)]">
                            ₹{row.ltp.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </div>
                          <div
                            className={`font-mono text-[10px] tabular-nums ${
                              chgPos ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {chgPos ? '+' : ''}
                            {row.changePct.toFixed(2)}%
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="px-2.5 py-2">
                      <div className="flex items-center gap-1.5">
                        <div className="h-1.5 w-12 overflow-hidden rounded-full bg-slate-700/40">
                          <div
                            className={`h-full ${
                              row.strengthScore >= 75
                                ? 'bg-emerald-400'
                                : row.strengthScore >= 55
                                  ? 'bg-cyan-400'
                                  : 'bg-slate-500'
                            }`}
                            style={{ width: `${row.strengthScore}%` }}
                          />
                        </div>
                        <span className="font-mono font-bold tabular-nums text-[var(--ob-text)]">
                          {row.strengthScore}
                        </span>
                      </div>
                    </td>

                    <td className="px-2.5 py-2">
                      {ob ? (
                        <div>
                          <div className="flex items-center gap-1 font-mono text-[11px] tabular-nums">
                            <span
                              className={
                                ob.direction === 'bullish'
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                              }
                            >
                              {ob.bottom.toFixed(1)}–{ob.top.toFixed(1)}
                            </span>
                            <span className="text-slate-500">
                              ({ob.distancePct.toFixed(2)}%)
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center gap-1">
                            <span
                              className={`rounded px-1 py-0.2 font-mono text-[9px] uppercase ${
                                ob.status === 'retesting'
                                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                                  : ob.status === 'unmitigated'
                                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                    : 'bg-slate-800 text-slate-400'
                              }`}
                            >
                              {ob.status}
                            </span>
                            <span className="font-mono text-[10px] text-slate-500">
                              {ob.displacementAtr.toFixed(1)}x ATR
                            </span>
                          </div>
                        </div>
                      ) : (
                        <span className="font-mono text-[11px] text-slate-500">
                          No active OB
                        </span>
                      )}
                    </td>

                    <td className="px-2.5 py-2">
                      {liq ? (
                        <div className="font-mono text-[11px] tabular-nums">
                          <div className="flex items-center gap-1">
                            <span className="text-amber-300">{liq.kind}</span>
                            <span className="text-slate-300">
                              ₹{liq.price.toFixed(1)}
                            </span>
                          </div>
                          {liq.sweepReclaimed ? (
                            <span className="inline-block rounded bg-amber-500/20 px-1 font-mono text-[9px] text-amber-300 border border-amber-500/40">
                              RECLAIMED
                            </span>
                          ) : liq.swept ? (
                            <span className="inline-block rounded bg-amber-500/10 px-1 font-mono text-[9px] text-amber-400">
                              SWEPT
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-500">
                              {liq.distancePct.toFixed(2)}% away
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-600">--</span>
                      )}
                    </td>

                    <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                      <span
                        className={
                          row.rvol >= 1.5
                            ? 'font-semibold text-cyan-300'
                            : 'text-slate-400'
                        }
                      >
                        {row.rvol.toFixed(2)}x
                      </span>
                    </td>

                    <td className="px-2.5 py-2">
                      <div className="flex max-w-[190px] flex-wrap gap-1">
                        {row.signals.slice(0, 3).map((sig) => (
                          <span
                            key={sig}
                            className="rounded border border-[#1f293b] bg-[#111827] px-1.5 py-0.5 font-mono text-[9px] text-slate-300"
                          >
                            {sig}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

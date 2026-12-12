'use client';

import { useEffect, useState } from 'react';
import {
  CandlestickChart,
  Layers,
  Star,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import type { PublicUser } from '@/lib/db/repositories';
import { getFeedStatus } from '@/lib/market/feed-status';
import type {
  ScanMeta,
  SymbolDetailResponse,
  Timeframe,
} from '@/lib/smc/types';
import { OptionsChainTab } from './OptionsChainTab';
import { SmcChart } from './chart/SmcChart';

interface StockDetailModalProps {
  open: boolean;
  selectedSymbol: string;
  detail: SymbolDetailResponse | null;
  rankIndex: number;
  totalUniverse: number;
  loading: boolean;
  theme: 'dark' | 'light';
  scanMeta: ScanMeta | null;
  sseConnected: boolean;
  user?: PublicUser | null;
  isWatchlisted?: boolean;
  onToggleWatchlist?: (symbol: string) => void;
  onOpenAuthModal?: () => void;
  onClose: () => void;
  onSelectTimeframe: (tf: Timeframe) => void;
}

function MiniSparkline({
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
  const w = 78;
  const h = 26;
  const pts = values
    .map((v, idx) => {
      const x = (idx / (values.length - 1)) * w;
      const y = h - ((v - min) / span) * (h - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline
        fill="none"
        stroke={positive ? '#10b981' : '#f43f5e'}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

export function StockDetailModal({
  open,
  selectedSymbol,
  detail,
  rankIndex,
  totalUniverse,
  loading,
  theme,
  scanMeta,
  sseConnected,
  user = null,
  isWatchlisted = false,
  onToggleWatchlist,
  onOpenAuthModal,
  onClose,
  onSelectTimeframe,
}: StockDetailModalProps) {
  const [modalTab, setModalTab] = useState<'chart' | 'options'>('chart');
  const [zoneTab, setZoneTab] = useState<'obs' | 'liquidity'>('obs');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  // Strict guard: never render stale data from a different ticker while loading!
  const matchedDetail =
    detail && detail.meta.symbol === selectedSymbol ? detail : null;

  const row = matchedDetail?.row;
  const meta = matchedDetail?.meta;
  const analysis = matchedDetail?.analysis;
  const isBull = row?.direction === 'bullish';
  const chgPos = (row?.changePct ?? 0) >= 0;

  const feedStatus = getFeedStatus(scanMeta, sseConnected);
  const isCsvDetail = Boolean(row?.isCustomCsv || matchedDetail?.dataSource === 'csv');
  const isLiveDetail = !isCsvDetail && matchedDetail?.dataSource === 'live';
  const sourceLabel = isCsvDetail
    ? 'CSV IMPORT'
    : isLiveDetail
      ? 'LIVE · NSE'
      : feedStatus.sourceBadge;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2.5 backdrop-blur-sm md:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${selectedSymbol} Order Block Detail`}
    >
      <div
        className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-panel)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header: always announces selectedSymbol immediately */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--ob-border)] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-bold ${
                !row
                  ? 'border-[var(--ob-border)] bg-[var(--ob-card)] text-[var(--ob-text-muted)]'
                  : isBull
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                    : 'border-rose-500/40 bg-rose-500/15 text-rose-400'
              }`}
            >
              {selectedSymbol.slice(0, 2)}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-mono text-base font-extrabold text-[var(--ob-text)]">
                  {selectedSymbol}
                </h2>
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-bold ${
                    isCsvDetail
                      ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                      : isLiveDetail || !feedStatus.isSimulated
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                        : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                  }`}
                >
                  {sourceLabel}
                </span>
                {meta && row && (
                  <>
                    <span className="rounded bg-[var(--ob-pill-bg)] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[var(--ob-text-muted)]">
                      {meta.sector} · Lot {meta.lotSize}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
                        isBull
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                          : 'border-rose-500/40 bg-rose-500/15 text-rose-400'
                      }`}
                    >
                      {isBull ? (
                        <TrendingUp className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <TrendingDown className="h-3 w-3" aria-hidden="true" />
                      )}
                      PICK · {row.direction.toUpperCase()} #{rankIndex || 1}
                    </span>
                  </>
                )}
              </div>
              <p className="text-xs text-[var(--ob-text-subtle)]">
                {meta ? meta.name : `Loading ${selectedSymbol} setup & SMC zones...`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {row && (
              <>
                <div className="hidden sm:block">
                  <MiniSparkline values={row.sparkline} positive={chgPos} />
                </div>
                <div className="text-right font-mono">
                  <div className="text-base font-extrabold tabular-nums text-[var(--ob-text)] sm:text-lg">
                    ₹{row.ltp.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                  <div
                    className={`text-xs font-semibold tabular-nums ${
                      chgPos ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {chgPos ? '+' : ''}
                    {row.changePct.toFixed(2)}% ({row.pointChange >= 0 ? '+' : ''}
                    {row.pointChange.toFixed(2)})
                  </div>
                </div>
              </>
            )}

            {onToggleWatchlist && (
              <button
                type="button"
                onClick={() => onToggleWatchlist(selectedSymbol)}
                aria-label={
                  isWatchlisted
                    ? `Remove ${selectedSymbol} from watchlist`
                    : `Add ${selectedSymbol} to watchlist`
                }
                aria-pressed={isWatchlisted}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 font-mono text-[11px] font-semibold transition ${
                  isWatchlisted
                    ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                    : 'border-[var(--ob-border)] text-[var(--ob-text-muted)] hover:border-amber-500/40 hover:text-amber-300'
                }`}
              >
                <Star
                  className={`h-3.5 w-3.5 ${isWatchlisted ? 'fill-amber-400 text-amber-400' : ''}`}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">{isWatchlisted ? 'Starred' : 'Watch'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--ob-border)] p-1.5 text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]"
              aria-label="Close detail popup"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Inner Mode Tabs: Chart & Setup | Options & Paper Trade */}
        <div className="flex items-center justify-between gap-2 border-b border-[var(--ob-border)] bg-[var(--ob-card)] px-4 py-2">
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Symbol detail sections">
            <button
              type="button"
              role="tab"
              aria-selected={modalTab === 'chart'}
              onClick={() => setModalTab('chart')}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 font-mono text-xs font-semibold transition ${
                modalTab === 'chart'
                  ? 'border-cyan-500/50 bg-cyan-500/20 text-cyan-300'
                  : 'border-[var(--ob-border)] bg-[var(--ob-panel)] text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]'
              }`}
            >
              <CandlestickChart className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Chart &amp; Setup</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={modalTab === 'options'}
              onClick={() => setModalTab('options')}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 font-mono text-xs font-semibold transition ${
                modalTab === 'options'
                  ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
                  : 'border-[var(--ob-border)] bg-[var(--ob-panel)] text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Options &amp; Paper Trade</span>
            </button>
          </div>

          {matchedDetail && (
            <span className="hidden font-mono text-[10px] text-[var(--ob-text-subtle)] sm:inline">
              Timeframe {matchedDetail.timeframe} · Updated {feedStatus.lastUpdatedLabel} IST
            </span>
          )}
        </div>

        {/* Scrollable Body */}
        {!matchedDetail || !row || !meta || !analysis ? (
          <div className="flex h-96 flex-col items-center justify-center gap-2 p-6 font-mono text-xs text-[var(--ob-text-muted)]">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent" />
            <span>
              {loading
                ? `Loading ${selectedSymbol} SMC zones & candles...`
                : `Fetching ${selectedSymbol} data...`}
            </span>
          </div>
        ) : modalTab === 'options' ? (
          <div className="flex-1 overflow-y-auto p-4">
            <OptionsChainTab
              symbol={meta.symbol}
              timeframe={matchedDetail.timeframe}
              row={row}
              scanCount={matchedDetail.scanMeta.scanCount}
              user={user}
              onOpenAuthModal={onOpenAuthModal}
            />
          </div>
        ) : (
          <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3.5 sm:p-4">
            {/* Compact Narrow-Screen Key Levels Strip (always right above chart on < lg) */}
            <div className="grid grid-cols-4 gap-1.5 font-mono text-[10px] lg:hidden">
              <div className="rounded border border-[var(--ob-border)] bg-[var(--ob-card)] px-2 py-1">
                <div className="text-[8.5px] uppercase text-[var(--ob-text-subtle)]">
                  OB ZONE
                </div>
                <div
                  className={`font-bold tabular-nums ${
                    isBull ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {row.primaryOb
                    ? `${row.primaryOb.bottom.toFixed(1)}–${row.primaryOb.top.toFixed(1)}`
                    : '--'}
                </div>
              </div>
              <div className="rounded border border-[var(--ob-border)] bg-[var(--ob-card)] px-2 py-1">
                <div className="text-[8.5px] uppercase text-[var(--ob-text-subtle)]">
                  STOCK SL
                </div>
                <div className="font-bold tabular-nums text-rose-400">
                  ₹{row.invalidationPrice.toFixed(1)}
                </div>
              </div>
              <div className="rounded border border-[var(--ob-border)] bg-[var(--ob-card)] px-2 py-1">
                <div className="text-[8.5px] uppercase text-[var(--ob-text-subtle)]">
                  TARGET
                </div>
                <div className="font-bold tabular-nums text-emerald-400">
                  ₹{row.targetPrice.toFixed(1)}
                </div>
              </div>
              <div className="rounded border border-[var(--ob-border)] bg-[var(--ob-card)] px-2 py-1">
                <div className="text-[8.5px] uppercase text-[var(--ob-text-subtle)]">
                  R:R
                </div>
                <div className="font-bold tabular-nums text-amber-300">
                  1:{row.riskReward.toFixed(1)}
                </div>
              </div>
            </div>

            {/* Chart & MTF come FIRST on narrow screens (order-1 lg:order-2) */}
            <div className="order-1 flex flex-col gap-2.5 lg:order-2">
              <div className="grid grid-cols-4 gap-2">
                {matchedDetail.mtfSummary.map((entry) => {
                  const active = entry.timeframe === matchedDetail.timeframe;
                  const bull = entry.trend === 'bullish';
                  const bear = entry.trend === 'bearish';
                  return (
                    <button
                      key={entry.timeframe}
                      type="button"
                      onClick={() => onSelectTimeframe(entry.timeframe)}
                      className={`rounded-lg border px-2.5 py-1.5 text-left transition ${
                        active
                          ? 'border-cyan-500/60 bg-cyan-500/10'
                          : 'border-[var(--ob-border)] bg-[var(--ob-card)] hover:border-slate-500'
                      }`}
                    >
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span className="font-bold text-[var(--ob-text)]">
                          {entry.timeframe}
                        </span>
                        <span
                          className={
                            bull
                              ? 'text-emerald-400'
                              : bear
                                ? 'text-rose-400'
                                : 'text-[var(--ob-text-subtle)]'
                          }
                        >
                          {bull ? 'BULL' : bear ? 'BEAR' : 'FLAT'}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-[var(--ob-text-muted)]">
                        {entry.retestingCount > 0
                          ? `${entry.retestingCount} Retest`
                          : `${entry.activeObCount} Active OB`}
                      </div>
                    </button>
                  );
                })}
              </div>

              <SmcChart
                symbol={meta.symbol}
                candles={matchedDetail.candles}
                analysis={analysis}
                theme={theme}
                heightClass="h-[260px] sm:h-[340px]"
                dataSource={matchedDetail.dataSource}
                lastCandleTime={matchedDetail.lastCandleTime}
              />
            </div>

            {/* Full 8-Tile Metrics Grid (above chart on lg+, below chart on narrow screens) */}
            <div className="order-2 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:order-1 lg:grid-cols-8">
              <div className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-card)] px-2.5 py-2">
                <div className="font-mono text-[9px] uppercase text-[var(--ob-text-subtle)]">
                  RANK
                </div>
                <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-[var(--ob-text)]">
                  #{rankIndex || 1} / {totalUniverse}
                </div>
              </div>

              <div className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-card)] px-2.5 py-2">
                <div className="font-mono text-[9px] uppercase text-[var(--ob-text-subtle)]">
                  CONV
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 font-mono text-xs font-bold tabular-nums text-[var(--ob-text)]">
                  <span>{row.strengthScore}</span>
                  <span className="flex gap-0.5">
                    {[1, 2, 3, 4, 5].map((d) => (
                      <span
                        key={d}
                        className={`h-1.5 w-1.5 rounded-full ${
                          d <= row.convictionDots
                            ? isBull
                              ? 'bg-emerald-400'
                              : 'bg-rose-400'
                            : 'bg-slate-600/40'
                        }`}
                      />
                    ))}
                  </span>
                </div>
              </div>

              <div className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-card)] px-2.5 py-2">
                <div className="font-mono text-[9px] uppercase text-[var(--ob-text-subtle)]">
                  VWAP
                </div>
                <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-cyan-300">
                  ₹{row.vwap.toFixed(2)}
                </div>
              </div>

              <div className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-card)] px-2.5 py-2">
                <div className="font-mono text-[9px] uppercase text-[var(--ob-text-subtle)]">
                  OB ZONE
                </div>
                <div
                  className={`mt-0.5 font-mono text-[11px] font-bold tabular-nums ${
                    isBull ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {row.primaryOb
                    ? `${row.primaryOb.bottom.toFixed(1)}–${row.primaryOb.top.toFixed(1)}`
                    : '--'}
                </div>
              </div>

              <div className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-card)] px-2.5 py-2">
                <div className="font-mono text-[9px] uppercase text-[var(--ob-text-subtle)]">
                  STOCK TARGET
                </div>
                <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-emerald-400">
                  ₹{row.targetPrice.toFixed(2)}
                </div>
              </div>

              <div className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-card)] px-2.5 py-2">
                <div className="font-mono text-[9px] uppercase text-[var(--ob-text-subtle)]">
                  STOCK INVALIDATION
                </div>
                <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-rose-400">
                  ₹{row.invalidationPrice.toFixed(2)}
                </div>
              </div>

              <div className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-card)] px-2.5 py-2">
                <div className="font-mono text-[9px] uppercase text-[var(--ob-text-subtle)]">
                  R:R
                </div>
                <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-amber-300">
                  1:{row.riskReward.toFixed(1)}
                </div>
              </div>

              <div className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-card)] px-2.5 py-2">
                <div className="font-mono text-[9px] uppercase text-[var(--ob-text-subtle)]">
                  RVOL
                </div>
                <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-[var(--ob-text)]">
                  {analysis.rvol.toFixed(2)}x
                </div>
              </div>
            </div>

            {/* Tabbed Order Blocks & Liquidity Pools */}
            <div className="order-3 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-card)]">
              <div className="flex items-center justify-between border-b border-[var(--ob-border)] px-3 py-1.5">
                <div className="flex items-center gap-2">
                  <Layers className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() => setZoneTab('obs')}
                    className={`rounded px-2 py-0.5 font-mono text-[11px] ${
                      zoneTab === 'obs'
                        ? 'bg-cyan-500/20 font-semibold text-cyan-300'
                        : 'text-[var(--ob-text-muted)]'
                    }`}
                  >
                    Order Blocks ({analysis.orderBlocks.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoneTab('liquidity')}
                    className={`rounded px-2 py-0.5 font-mono text-[11px] ${
                      zoneTab === 'liquidity'
                        ? 'bg-amber-500/20 font-semibold text-amber-300'
                        : 'text-[var(--ob-text-muted)]'
                    }`}
                  >
                    Liquidity Pools ({analysis.liquidityPools.length})
                  </button>
                </div>
                <span className="font-mono text-[10px] text-[var(--ob-text-subtle)]">
                  ATR ₹{analysis.atr.toFixed(2)}
                </span>
              </div>

              <div className="max-h-36 overflow-y-auto">
                {zoneTab === 'obs' ? (
                  <table className="w-full text-left font-mono text-[11px]">
                    <thead className="border-b border-[var(--ob-border)] text-[10px] uppercase text-[var(--ob-text-subtle)]">
                      <tr>
                        <th className="px-3 py-1.5">Side</th>
                        <th className="px-3 py-1.5">Zone (Low–High)</th>
                        <th className="px-3 py-1.5">50% EQ</th>
                        <th className="px-3 py-1.5">Impulse</th>
                        <th className="px-3 py-1.5">Status</th>
                        <th className="px-3 py-1.5 text-right">Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--ob-border)]/50">
                      {analysis.orderBlocks.map((ob) => (
                        <tr key={ob.id}>
                          <td
                            className={`px-3 py-1.5 font-semibold uppercase ${
                              ob.direction === 'bullish'
                                ? 'text-emerald-400'
                                : 'text-rose-400'
                            }`}
                          >
                            {ob.direction}
                          </td>
                          <td className="px-3 py-1.5 tabular-nums text-[var(--ob-text)]">
                            ₹{ob.bottom.toFixed(2)} – ₹{ob.top.toFixed(2)}
                          </td>
                          <td className="px-3 py-1.5 tabular-nums text-[var(--ob-text-muted)]">
                            ₹{ob.mid.toFixed(2)}
                          </td>
                          <td className="px-3 py-1.5 tabular-nums text-[var(--ob-text-muted)]">
                            {ob.displacementAtr.toFixed(1)}x
                            {ob.hasFvg ? ' +FVG' : ''}
                            {ob.hasBos ? ' +BOS' : ''}
                          </td>
                          <td className="px-3 py-1.5 uppercase text-[10px]">
                            <span className="rounded bg-[var(--ob-pill-bg)] px-1.5 py-0.5 text-[var(--ob-text-muted)]">
                              {ob.status}
                            </span>
                          </td>
                          <td className="px-3 py-1.5 text-right font-bold tabular-nums text-[var(--ob-text)]">
                            {ob.strengthScore}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-full text-left font-mono text-[11px]">
                    <thead className="border-b border-[var(--ob-border)] text-[10px] uppercase text-[var(--ob-text-subtle)]">
                      <tr>
                        <th className="px-3 py-1.5">Pool</th>
                        <th className="px-3 py-1.5">Side</th>
                        <th className="px-3 py-1.5">Level</th>
                        <th className="px-3 py-1.5">Touches</th>
                        <th className="px-3 py-1.5">Sweep State</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--ob-border)]/50">
                      {analysis.liquidityPools.map((pool) => (
                        <tr key={pool.id}>
                          <td className="px-3 py-1.5 font-semibold text-amber-400">
                            {pool.kind}
                          </td>
                          <td className="px-3 py-1.5 text-[var(--ob-text-muted)]">
                            {pool.side === 'buy_side' ? 'BSL (High)' : 'SSL (Low)'}
                          </td>
                          <td className="px-3 py-1.5 tabular-nums text-[var(--ob-text)]">
                            ₹{pool.price.toFixed(2)}
                          </td>
                          <td className="px-3 py-1.5 tabular-nums text-[var(--ob-text-muted)]">
                            {pool.touchCount}x
                          </td>
                          <td className="px-3 py-1.5 text-[10px]">
                            {pool.sweepReclaimed ? (
                              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-semibold text-amber-300">
                                SWEPT + RECLAIMED
                              </span>
                            ) : pool.swept ? (
                              <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-amber-400">
                                SWEPT
                              </span>
                            ) : (
                              <span className="rounded bg-[var(--ob-pill-bg)] px-1.5 py-0.5 text-[var(--ob-text-subtle)]">
                                RESTING
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

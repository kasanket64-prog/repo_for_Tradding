'use client';

import { useState } from 'react';
import { Layers, TrendingDown, TrendingUp } from 'lucide-react';
import type { SymbolDetailResponse, Timeframe } from '@/lib/smc/types';
import { SmcChart } from './chart/SmcChart';

interface ChartPanelProps {
  detail: SymbolDetailResponse | null;
  loading: boolean;
  onSelectTimeframe: (tf: Timeframe) => void;
}

export function ChartPanel({
  detail,
  loading,
  onSelectTimeframe,
}: ChartPanelProps) {
  const [zoneTab, setZoneTab] = useState<'obs' | 'liquidity'>('obs');

  if (!detail) {
    return (
      <div className="flex h-[520px] items-center justify-center rounded-lg border border-[#1c2536] bg-[#0d121c] font-mono text-xs text-slate-400">
        {loading ? 'Loading chart & SMC zones...' : 'Select a contract to inspect'}
      </div>
    );
  }

  const { meta, candles, analysis, row, mtfSummary, timeframe } = detail;
  const chgPos = row.changePct >= 0;

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-[#1c2536] bg-[#0d121c] p-3">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1c2536] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-mono text-base font-bold text-slate-100">
              {meta.symbol}
            </h2>
            <span className="rounded border border-[#1f293b] bg-[#111827] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
              {meta.sector}
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              Lot {meta.lotSize}
            </span>
          </div>
          <p className="text-xs text-slate-400">{meta.name}</p>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-right">
            <div className="font-mono text-base font-bold tabular-nums text-slate-100">
              ₹{row.ltp.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div
              className={`font-mono text-xs font-medium tabular-nums ${
                chgPos ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {chgPos ? '+' : ''}
              {row.changePct.toFixed(2)}% · RVOL {analysis.rvol.toFixed(2)}x
            </div>
          </div>

          <div
            className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 font-mono text-xs font-semibold ${
              analysis.trend === 'bullish'
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : analysis.trend === 'bearish'
                  ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                  : 'border-slate-600 bg-slate-800 text-slate-300'
            }`}
          >
            {analysis.trend === 'bullish' ? (
              <TrendingUp className="h-3.5 w-3.5" />
            ) : analysis.trend === 'bearish' ? (
              <TrendingDown className="h-3.5 w-3.5" />
            ) : null}
            <span className="uppercase">{analysis.trend}</span>
          </div>
        </div>
      </div>

      {/* MTF Alignment Strip */}
      <div className="grid grid-cols-4 gap-1.5">
        {mtfSummary.map((entry) => {
          const active = entry.timeframe === timeframe;
          const bull = entry.trend === 'bullish';
          const bear = entry.trend === 'bearish';
          return (
            <button
              key={entry.timeframe}
              type="button"
              onClick={() => onSelectTimeframe(entry.timeframe)}
              className={`rounded border px-2 py-1.5 text-left transition ${
                active
                  ? 'border-cyan-500/50 bg-cyan-500/10'
                  : 'border-[#1c2536] bg-[#070a10] hover:border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="font-bold text-slate-200">
                  {entry.timeframe}
                </span>
                <span
                  className={
                    bull
                      ? 'text-emerald-400'
                      : bear
                        ? 'text-rose-400'
                        : 'text-slate-400'
                  }
                >
                  {bull ? 'BULL' : bear ? 'BEAR' : 'FLAT'}
                </span>
              </div>
              <div className="mt-0.5 font-mono text-[10px] tabular-nums text-slate-400">
                {entry.retestingCount > 0 ? (
                  <span className="text-cyan-300">
                    {entry.retestingCount} Retest
                  </span>
                ) : (
                  <span>{entry.activeObCount} Active OB</span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Candlestick + SMC Overlay Chart */}
      <SmcChart symbol={meta.symbol} candles={candles} analysis={analysis} />

      {/* Zone Details Tabs */}
      <div className="rounded border border-[#1c2536] bg-[#070a10]">
        <div className="flex items-center justify-between border-b border-[#1c2536] px-3 py-1.5">
          <div className="flex items-center gap-2">
            <Layers className="h-3.5 w-3.5 text-cyan-400" />
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => setZoneTab('obs')}
                className={`rounded px-2 py-0.5 font-mono text-[11px] transition ${
                  zoneTab === 'obs'
                    ? 'bg-cyan-500/20 text-cyan-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Order Blocks ({analysis.orderBlocks.length})
              </button>
              <button
                type="button"
                onClick={() => setZoneTab('liquidity')}
                className={`rounded px-2 py-0.5 font-mono text-[11px] transition ${
                  zoneTab === 'liquidity'
                    ? 'bg-amber-500/20 text-amber-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Liquidity Pools ({analysis.liquidityPools.length})
              </button>
            </div>
          </div>
          <span className="font-mono text-[10px] text-slate-500">
            ATR ₹{analysis.atr.toFixed(2)}
          </span>
        </div>

        <div className="max-h-44 overflow-y-auto">
          {zoneTab === 'obs' ? (
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="border-b border-[#151e2e] bg-[#0a0f18] text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="px-2.5 py-1.5">Side</th>
                  <th className="px-2.5 py-1.5">Zone (Low–High)</th>
                  <th className="px-2.5 py-1.5">50% EQ</th>
                  <th className="px-2.5 py-1.5">Impulse</th>
                  <th className="px-2.5 py-1.5">Status</th>
                  <th className="px-2.5 py-1.5 text-right">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#131b2b]">
                {analysis.orderBlocks.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-3 py-4 text-center text-slate-500"
                    >
                      No Order Blocks detected under current ATR threshold.
                    </td>
                  </tr>
                ) : (
                  analysis.orderBlocks.map((ob) => (
                    <tr key={ob.id} className="hover:bg-[#0f1624]">
                      <td
                        className={`px-2.5 py-1.5 font-semibold uppercase ${
                          ob.direction === 'bullish'
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                        }`}
                      >
                        {ob.direction}
                      </td>
                      <td className="px-2.5 py-1.5 tabular-nums text-slate-200">
                        ₹{ob.bottom.toFixed(2)} – ₹{ob.top.toFixed(2)}
                      </td>
                      <td className="px-2.5 py-1.5 tabular-nums text-slate-400">
                        ₹{ob.mid.toFixed(2)}
                      </td>
                      <td className="px-2.5 py-1.5 tabular-nums text-slate-300">
                        {ob.displacementAtr.toFixed(1)}x
                        {ob.hasFvg ? ' +FVG' : ''}
                        {ob.hasBos ? ' +BOS' : ''}
                      </td>
                      <td className="px-2.5 py-1.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] uppercase ${
                            ob.status === 'retesting'
                              ? 'bg-cyan-500/20 text-cyan-300'
                              : ob.status === 'unmitigated'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {ob.status}
                        </span>
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-bold tabular-nums text-slate-200">
                        {ob.strengthScore}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="border-b border-[#151e2e] bg-[#0a0f18] text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="px-2.5 py-1.5">Pool</th>
                  <th className="px-2.5 py-1.5">Side</th>
                  <th className="px-2.5 py-1.5">Level</th>
                  <th className="px-2.5 py-1.5">Touches</th>
                  <th className="px-2.5 py-1.5">Sweep State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#131b2b]">
                {analysis.liquidityPools.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-3 py-4 text-center text-slate-500"
                    >
                      No equal highs/lows clustered in lookback window.
                    </td>
                  </tr>
                ) : (
                  analysis.liquidityPools.map((pool) => (
                    <tr key={pool.id} className="hover:bg-[#0f1624]">
                      <td className="px-2.5 py-1.5 font-semibold text-amber-300">
                        {pool.kind}
                      </td>
                      <td className="px-2.5 py-1.5 text-slate-400">
                        {pool.side === 'buy_side' ? 'BSL (High)' : 'SSL (Low)'}
                      </td>
                      <td className="px-2.5 py-1.5 tabular-nums text-slate-200">
                        ₹{pool.price.toFixed(2)}
                      </td>
                      <td className="px-2.5 py-1.5 tabular-nums text-slate-300">
                        {pool.touchCount}x
                      </td>
                      <td className="px-2.5 py-1.5">
                        {pool.sweepReclaimed ? (
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] text-amber-300">
                            SWEPT + RECLAIMED
                          </span>
                        ) : pool.swept ? (
                          <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[9px] text-amber-400">
                            SWEPT
                          </span>
                        ) : (
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] text-slate-400">
                            RESTING
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

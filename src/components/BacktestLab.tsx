'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  FlaskConical,
  History,
  Play,
  ShieldCheck,
} from 'lucide-react';
import type { BacktestResult, EquityPoint } from '@/lib/backtest/types';
import type { SavedBacktestSummary } from '@/lib/db/repositories';
import type { Timeframe } from '@/lib/smc/types';

interface BacktestLabProps {
  symbols: string[];
  initialSymbol?: string;
  initialTimeframe?: Timeframe;
}

function formatInr(val: number): string {
  return `₹${val.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function EquityCurveChart({ points }: { points: EquityPoint[] }) {
  if (points.length < 2) {
    return (
      <div className="flex h-44 items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] font-mono text-xs text-[var(--ob-text-subtle)]">
        Insufficient closed trades to plot equity curve
      </div>
    );
  }

  const width = 680;
  const height = 180;
  const padX = 16;
  const padY = 18;
  const values = points.map((p) => p.equity);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = Math.max(100, maxVal - minVal);
  const startEquity = points[0].equity;
  const endEquity = points[points.length - 1].equity;
  const isPositive = endEquity >= startEquity;

  const coords = points.map((p, idx) => {
    const x = padX + (idx / Math.max(1, points.length - 1)) * (width - padX * 2);
    const y =
      height -
      padY -
      ((p.equity - minVal) / span) * (height - padY * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const baselineY =
    height -
    padY -
    ((startEquity - minVal) / span) * (height - padY * 2);

  return (
    <div className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] p-3">
      <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-[var(--ob-text-subtle)]">
        <span>Peak {formatInr(maxVal)}</span>
        <span>Base {formatInr(startEquity)}</span>
        <span>Low {formatInr(minVal)}</span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-44 w-full"
        role="img"
        aria-label="Backtest equity curve chart"
      >
        <line
          x1={padX}
          y1={baselineY}
          x2={width - padX}
          y2={baselineY}
          stroke="#475569"
          strokeDasharray="4 4"
          strokeWidth="1"
        />
        <polyline
          fill="none"
          stroke={isPositive ? '#10b981' : '#f43f5e'}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={coords.join(' ')}
        />
      </svg>
    </div>
  );
}

export function BacktestLab({
  symbols,
  initialSymbol = 'RECLTD',
  initialTimeframe = '5m',
}: BacktestLabProps) {
  const [symbol, setSymbol] = useState<string>(initialSymbol);
  const [timeframe, setTimeframe] = useState<Timeframe>(initialTimeframe);
  const [slippageBps, setSlippageBps] = useState<number>(5);
  const [minConfidence, setMinConfidence] = useState<number>(55);
  const [targetMode, setTargetMode] = useState<'TP1' | 'TP2'>('TP1');
  const [maxHoldBars, setMaxHoldBars] = useState<number>(24);
  const [csvText, setCsvText] = useState<string>('');
  const [showCsvBox, setShowCsvBox] = useState<boolean>(false);

  const [running, setRunning] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [savedRuns, setSavedRuns] = useState<SavedBacktestSummary[]>([]);

  const loadHistory = useCallback(async () => {
    try {
      const res = await fetch('/api/backtest', { cache: 'no-store' });
      if (res.ok) {
        const json = (await res.json()) as { runs?: SavedBacktestSummary[] };
        if (Array.isArray(json.runs)) {
          setSavedRuns(json.runs);
        }
      }
    } catch {
      // Non-fatal history read error
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const handleRunBacktest = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch('/api/backtest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol,
          timeframe,
          slippageBps,
          minConfidence,
          targetMode,
          maxHoldBars,
          csvText: showCsvBox && csvText.trim() ? csvText : undefined,
        }),
      });
      const data = (await res.json()) as {
        result?: BacktestResult;
        runs?: SavedBacktestSummary[];
        error?: string;
      };
      if (!res.ok || !data.result) {
        setError(data.error ?? 'Backtest failed');
        return;
      }
      setResult(data.result);
      if (Array.isArray(data.runs)) {
        setSavedRuns(data.runs);
      }
    } catch {
      setError('Failed to execute backtest request');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Controls Card */}
      <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ob-border)] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/15 text-cyan-300">
              <FlaskConical className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-sans text-sm font-bold text-[var(--ob-text)]">
                Zero-Lookahead Historical Order Block Backtest Lab
              </h1>
              <p className="text-xs text-[var(--ob-text-muted)]">
                Bar-by-bar walk-forward replay with strictly hidden future bars, next-open fills, slippage, and SL-first priority
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 font-mono text-[10px] font-bold text-emerald-400">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            NO LOOKAHEAD · SQLITE LOGGED
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <label
              htmlFor="bt-symbol"
              className="mb-1 block font-mono text-[10px] uppercase text-[var(--ob-text-subtle)]"
            >
              NSE F&amp;O Symbol
            </label>
            <select
              id="bt-symbol"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              className="w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] px-2.5 py-1.5 font-mono text-xs text-[var(--ob-text)] focus:border-cyan-500/50 focus:outline-none"
            >
              {symbols.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="bt-tf"
              className="mb-1 block font-mono text-[10px] uppercase text-[var(--ob-text-subtle)]"
            >
              Timeframe
            </label>
            <select
              id="bt-tf"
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
              htmlFor="bt-slippage"
              className="mb-1 block font-mono text-[10px] uppercase text-[var(--ob-text-subtle)]"
            >
              Slippage (bps)
            </label>
            <input
              id="bt-slippage"
              type="number"
              min={0}
              max={100}
              value={slippageBps}
              onChange={(e) => setSlippageBps(Number(e.target.value))}
              className="w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] px-2.5 py-1.5 font-mono text-xs text-[var(--ob-text)] focus:border-cyan-500/50 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="bt-conf"
              className="mb-1 block font-mono text-[10px] uppercase text-[var(--ob-text-subtle)]"
            >
              Min Confidence (%)
            </label>
            <input
              id="bt-conf"
              type="number"
              min={40}
              max={95}
              value={minConfidence}
              onChange={(e) => setMinConfidence(Number(e.target.value))}
              className="w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] px-2.5 py-1.5 font-mono text-xs text-[var(--ob-text)] focus:border-cyan-500/50 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="bt-target"
              className="mb-1 block font-mono text-[10px] uppercase text-[var(--ob-text-subtle)]"
            >
              Exit Target
            </label>
            <select
              id="bt-target"
              value={targetMode}
              onChange={(e) => setTargetMode(e.target.value === 'TP2' ? 'TP2' : 'TP1')}
              className="w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] px-2.5 py-1.5 font-mono text-xs text-[var(--ob-text)] focus:border-cyan-500/50 focus:outline-none"
            >
              <option value="TP1">Ref T1 (1.5R)</option>
              <option value="TP2">Ref T2 (2.6R)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="bt-hold"
              className="mb-1 block font-mono text-[10px] uppercase text-[var(--ob-text-subtle)]"
            >
              Max Hold Bars
            </label>
            <input
              id="bt-hold"
              type="number"
              min={2}
              max={120}
              value={maxHoldBars}
              onChange={(e) => setMaxHoldBars(Number(e.target.value))}
              className="w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] px-2.5 py-1.5 font-mono text-xs text-[var(--ob-text)] focus:border-cyan-500/50 focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowCsvBox((v) => !v)}
            className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-card)] px-3 py-1.5 font-mono text-xs text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]"
          >
            {showCsvBox ? 'Hide Custom CSV Input' : 'Use Custom Historical CSV (Optional)'}
          </button>

          <button
            type="button"
            onClick={() => void handleRunBacktest()}
            disabled={running}
            className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/20 px-4 py-2 font-mono text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/30 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{running ? 'Running Walk-Forward...' : 'Run Zero-Lookahead Backtest'}</span>
          </button>
        </div>

        {showCsvBox && (
          <div className="mt-3">
            <label
              htmlFor="bt-csv"
              className="mb-1 block font-mono text-[10px] text-[var(--ob-text-muted)]"
            >
              Paste OHLCV CSV (at least 50 bars: timestamp,open,high,low,close,volume)
            </label>
            <textarea
              id="bt-csv"
              rows={4}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="time,open,high,low,close,volume..."
              className="w-full rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] p-2.5 font-mono text-xs text-[var(--ob-text)] focus:border-cyan-500/50 focus:outline-none"
            />
          </div>
        )}

        {error && (
          <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 font-mono text-xs text-rose-400">
            {error}
          </div>
        )}
      </div>

      {/* Results View */}
      {result && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)] px-4 py-2.5 font-mono text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-[var(--ob-text)]">
                {result.symbol} ({result.timeframe})
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                ZERO-LOOKAHEAD VERIFIED
              </span>
              <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                {result.dataSource}
              </span>
            </div>
            <span className="text-[var(--ob-text-muted)]">
              Bars tested: {result.metrics.barsTested} · Slippage drag: -
              {result.metrics.totalSlippageCostPct.toFixed(2)}%
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6 font-mono">
            <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)] p-3">
              <div className="text-[10px] uppercase text-[var(--ob-text-subtle)]">Net Return</div>
              <div
                className={`mt-1 text-base font-extrabold tabular-nums ${
                  result.metrics.netReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {result.metrics.netReturnPct >= 0 ? '+' : ''}
                {result.metrics.netReturnPct.toFixed(2)}%
              </div>
              <div className="text-[10px] text-[var(--ob-text-muted)]">
                Eq {formatInr(result.metrics.finalEquity)}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)] p-3">
              <div className="text-[10px] uppercase text-[var(--ob-text-subtle)]">Win Rate</div>
              <div className="mt-1 text-base font-extrabold tabular-nums text-[var(--ob-text)]">
                {result.metrics.winRatePct.toFixed(1)}%
              </div>
              <div className="text-[10px] text-[var(--ob-text-muted)]">
                {result.metrics.wins}W / {result.metrics.losses}L
              </div>
            </div>

            <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)] p-3">
              <div className="text-[10px] uppercase text-[var(--ob-text-subtle)]">Profit Factor</div>
              <div className="mt-1 text-base font-extrabold tabular-nums text-cyan-300">
                {result.metrics.profitFactor.toFixed(2)}
              </div>
              <div className="text-[10px] text-[var(--ob-text-muted)]">
                Exp {result.metrics.expectancyPct.toFixed(2)}%/trd
              </div>
            </div>

            <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)] p-3">
              <div className="text-[10px] uppercase text-[var(--ob-text-subtle)]">Max Drawdown</div>
              <div className="mt-1 text-base font-extrabold tabular-nums text-rose-400">
                -{result.metrics.maxDrawdownPct.toFixed(2)}%
              </div>
              <div className="text-[10px] text-[var(--ob-text-muted)]">Peak-to-trough</div>
            </div>

            <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)] p-3">
              <div className="text-[10px] uppercase text-[var(--ob-text-subtle)]">Avg R-Multiple</div>
              <div className="mt-1 text-base font-extrabold tabular-nums text-amber-300">
                {result.metrics.avgRMultiple.toFixed(2)}R
              </div>
              <div className="text-[10px] text-[var(--ob-text-muted)]">SL-first checks</div>
            </div>

            <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)] p-3">
              <div className="text-[10px] uppercase text-[var(--ob-text-subtle)]">Total Trades</div>
              <div className="mt-1 text-base font-extrabold tabular-nums text-[var(--ob-text)]">
                {result.metrics.totalTrades}
              </div>
              <div className="text-[10px] text-[var(--ob-text-muted)]">
                {result.config.slippageBps} bps slip
              </div>
            </div>
          </div>

          <EquityCurveChart points={result.equityCurve} />

          <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)]">
            <div className="flex items-center gap-2 border-b border-[var(--ob-border)] px-4 py-2.5 font-mono text-xs font-bold text-[var(--ob-text)]">
              <Activity className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              <span>Walk-Forward Setup Trades ({result.trades.length})</span>
            </div>
            <div className="max-h-64 overflow-auto">
              {result.trades.length === 0 ? (
                <div className="px-4 py-6 text-center font-mono text-xs text-[var(--ob-text-subtle)]">
                  No setups met confidence {result.config.minConfidence}% within this bar window.
                </div>
              ) : (
                <table className="w-full text-left font-mono text-[11px]">
                  <thead className="border-b border-[var(--ob-border)] bg-[var(--ob-card)] text-[10px] uppercase text-[var(--ob-text-subtle)]">
                    <tr>
                      <th className="px-3 py-1.5">#</th>
                      <th className="px-3 py-1.5">Setup</th>
                      <th className="px-3 py-1.5">Entry</th>
                      <th className="px-3 py-1.5">Exit</th>
                      <th className="px-3 py-1.5">Inv / Tgt</th>
                      <th className="px-3 py-1.5">Exit Reason</th>
                      <th className="px-3 py-1.5 text-right">R</th>
                      <th className="px-3 py-1.5 text-right">Return</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--ob-border)]/40">
                    {result.trades.map((t, idx) => (
                      <tr key={t.id}>
                        <td className="px-3 py-1.5 text-[var(--ob-text-subtle)]">{idx + 1}</td>
                        <td className="px-3 py-1.5">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                              t.direction === 'bullish'
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-rose-500/15 text-rose-400'
                            }`}
                          >
                            {t.direction}
                          </span>
                        </td>
                        <td className="px-3 py-1.5 tabular-nums text-[var(--ob-text)]">
                          ₹{t.entryPrice.toFixed(2)}
                        </td>
                        <td className="px-3 py-1.5 tabular-nums text-[var(--ob-text)]">
                          ₹{t.exitPrice.toFixed(2)}
                        </td>
                        <td className="px-3 py-1.5 tabular-nums text-[var(--ob-text-muted)]">
                          ₹{t.stopLoss.toFixed(1)} / ₹{t.targetPrice.toFixed(1)}
                        </td>
                        <td className="px-3 py-1.5 text-[10px] text-[var(--ob-text-muted)]">
                          {t.exitReason}
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums text-amber-300">
                          {t.rMultiple.toFixed(2)}R
                        </td>
                        <td
                          className={`px-3 py-1.5 text-right font-bold tabular-nums ${
                            t.returnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {t.returnPct >= 0 ? '+' : ''}
                          {t.returnPct.toFixed(2)}%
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

      {/* Recent Persisted Runs */}
      <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)]">
        <div className="flex items-center gap-2 border-b border-[var(--ob-border)] px-4 py-2.5 font-mono text-xs font-bold text-[var(--ob-text)]">
          <History className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          <span>Recent Persisted Backtest Runs ({savedRuns.length})</span>
        </div>
        <div className="max-h-52 overflow-auto">
          {savedRuns.length === 0 ? (
            <div className="px-4 py-5 text-center font-mono text-xs text-[var(--ob-text-subtle)]">
              No saved runs yet. Click &quot;Run Zero-Lookahead Backtest&quot; above.
            </div>
          ) : (
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="border-b border-[var(--ob-border)] bg-[var(--ob-card)] text-[10px] uppercase text-[var(--ob-text-subtle)]">
                <tr>
                  <th className="px-3 py-1.5">Symbol</th>
                  <th className="px-3 py-1.5">TF</th>
                  <th className="px-3 py-1.5">Source</th>
                  <th className="px-3 py-1.5">Trades</th>
                  <th className="px-3 py-1.5">Win Rate</th>
                  <th className="px-3 py-1.5">PF</th>
                  <th className="px-3 py-1.5 text-right">Net Return</th>
                  <th className="px-3 py-1.5 text-right">Max DD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ob-border)]/40">
                {savedRuns.map((run) => (
                  <tr
                    key={run.id}
                    onClick={() => {
                      setSymbol(run.symbol);
                      setTimeframe(run.timeframe as Timeframe);
                    }}
                    className="cursor-pointer hover:bg-[var(--ob-card)]"
                  >
                    <td className="px-3 py-1.5 font-bold text-[var(--ob-text)]">{run.symbol}</td>
                    <td className="px-3 py-1.5 text-[var(--ob-text-muted)]">{run.timeframe}</td>
                    <td className="px-3 py-1.5 text-[10px] text-amber-300">{run.dataSource}</td>
                    <td className="px-3 py-1.5 tabular-nums">{run.totalTrades}</td>
                    <td className="px-3 py-1.5 tabular-nums">{run.winRatePct.toFixed(1)}%</td>
                    <td className="px-3 py-1.5 tabular-nums text-cyan-300">
                      {run.profitFactor.toFixed(2)}
                    </td>
                    <td
                      className={`px-3 py-1.5 text-right font-bold tabular-nums ${
                        run.netReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {run.netReturnPct >= 0 ? '+' : ''}
                      {run.netReturnPct.toFixed(2)}%
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-rose-400">
                      -{run.maxDrawdownPct.toFixed(2)}%
                    </td>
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

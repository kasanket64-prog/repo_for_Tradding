'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ColorType,
  CrosshairMode,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type SeriesMarker,
  type Time,
} from 'lightweight-charts';
import {
  Compass,
  Maximize2,
  Minimize2,
  RotateCcw,
} from 'lucide-react';
import { formatTechnicalState } from '@/lib/compliance/sebi';
import type { Candle, SmcAnalysis } from '@/lib/smc/types';
import { SmcZoneOverlayPrimitive } from './SmcPrimitives';

interface SmcChartProps {
  symbol: string;
  candles: Candle[];
  analysis: SmcAnalysis;
  theme?: 'dark' | 'light';
  heightClass?: string;
  dataSource?: 'live' | 'simulated' | 'csv';
  lastCandleTime?: number;
}

function formatLastBarIst(epochSec: number): string {
  if (!Number.isFinite(epochSec) || epochSec <= 0) return '--';
  return `${new Date(epochSec * 1000).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })} IST`;
}

export function SmcChart({
  symbol,
  candles,
  analysis,
  theme = 'dark',
  heightClass = 'h-[370px]',
  dataSource = 'simulated',
  lastCandleTime,
}: SmcChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const primitiveRef = useRef<SmcZoneOverlayPrimitive | null>(null);
  const lastFitKeyRef = useRef<string>('');

  const [showOrderBlocks, setShowOrderBlocks] = useState(true);
  const [showMitigated, setShowMitigated] = useState(false);
  const [showFvgs, setShowFvgs] = useState(true);
  const [showLiquidity, setShowLiquidity] = useState(true);
  const [showStructure, setShowStructure] = useState(true);
  const [showSignals, setShowSignals] = useState(true);
  const [expanded, setExpanded] = useState(false);

  // Initialize Lightweight Charts instance.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const isLight = theme === 'light';

    const chart = createChart(el, {
      width: el.clientWidth || 640,
      height: el.clientHeight || 370,
      layout: {
        background: {
          type: ColorType.Solid,
          color: isLight ? '#ffffff' : '#05070a',
        },
        textColor: isLight ? '#475569' : '#94a3b8',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: isLight ? '#f1f5f9' : '#101622' },
        horzLines: { color: isLight ? '#f1f5f9' : '#101622' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: isLight ? '#94a3b8' : '#334155',
          labelBackgroundColor: isLight ? '#0f172a' : '#1e293b',
        },
        horzLine: {
          color: isLight ? '#94a3b8' : '#334155',
          labelBackgroundColor: isLight ? '#0f172a' : '#1e293b',
        },
      },
      rightPriceScale: {
        borderColor: isLight ? '#e2e8f0' : '#1c2536',
        scaleMargins: { top: 0.1, bottom: 0.22 },
      },
      timeScale: {
        borderColor: isLight ? '#e2e8f0' : '#1c2536',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 8,
      },
    });

    const candleSeries = chart.addCandlestickSeries({
      upColor: '#10b981',
      downColor: '#f43f5e',
      borderVisible: false,
      wickUpColor: '#10b981',
      wickDownColor: '#f43f5e',
    });

    const volumeSeries = chart.addHistogramSeries({
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    const primitive = new SmcZoneOverlayPrimitive();
    candleSeries.attachPrimitive(primitive);

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;
    primitiveRef.current = primitive;

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          chart.applyOptions({ width, height });
          primitive.updateAllViews();
        }
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      primitiveRef.current = null;
    };
  }, [theme]);

  // Push candle + marker + overlay updates whenever data or layer toggles change.
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const volumeSeries = volumeSeriesRef.current;
    const primitive = primitiveRef.current;
    const chart = chartRef.current;
    if (!candleSeries || !volumeSeries || !primitive || !chart) return;

    const candleData = candles.map((c) => ({
      time: c.time as Time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));

    const volumeData = candles.map((c) => ({
      time: c.time as Time,
      value: c.volume,
      color:
        c.close >= c.open
          ? 'rgba(16, 185, 129, 0.28)'
          : 'rgba(244, 63, 94, 0.28)',
    }));

    candleSeries.setData(candleData);
    volumeSeries.setData(volumeData);

    // Merge structure breaks + Buy/Sell/Hold markers into strictly non-decreasing time order
    const mergedMarkers: SeriesMarker<Time>[] = [];

    if (showStructure) {
      for (const sb of analysis.structureBreaks.slice(-16)) {
        mergedMarkers.push({
          time: sb.time as Time,
          position: sb.direction === 'bullish' ? 'belowBar' : 'aboveBar',
          color:
            sb.kind === 'CHoCH'
              ? '#06b6d4'
              : sb.direction === 'bullish'
                ? '#10b981'
                : '#f43f5e',
          shape: sb.direction === 'bullish' ? 'arrowUp' : 'arrowDown',
          text: sb.kind,
        });
      }
    }

    if (showSignals && analysis.tradeSignals) {
      for (const sig of analysis.tradeSignals) {
        const sigState = formatTechnicalState(sig.action);
        mergedMarkers.push({
          time: sig.time as Time,
          position: sig.action === 'BUY' ? 'belowBar' : 'aboveBar',
          color:
            sig.action === 'BUY'
              ? '#10b981'
              : sig.action === 'SELL'
                ? '#f43f5e'
                : '#f59e0b',
          shape:
            sig.action === 'BUY'
              ? 'arrowUp'
              : sig.action === 'SELL'
                ? 'arrowDown'
                : 'circle',
          text: sigState.shortMarker,
        });
      }
    }

    mergedMarkers.sort((a, b) => Number(a.time) - Number(b.time));
    candleSeries.setMarkers(mergedMarkers);

    const lastCandle = candles[candles.length - 1];
    primitive.setData(
      analysis.orderBlocks,
      analysis.fvgs,
      analysis.liquidityPools,
      {
        showOrderBlocks,
        showMitigated,
        showFvgs,
        showLiquidity,
        showSignals,
        theme,
      },
      analysis.tradePlan,
      lastCandle
        ? { time: lastCandle.time, close: lastCandle.close }
        : undefined,
    );

    const stepSec = candles.length > 1 ? candles[1].time - candles[0].time : 0;
    const fitKey = `${symbol}:${candles[0]?.time ?? 0}:${stepSec}`;
    if (lastFitKeyRef.current !== fitKey) {
      lastFitKeyRef.current = fitKey;
      chart.timeScale().fitContent();
    }
  }, [
    symbol,
    candles,
    analysis,
    showOrderBlocks,
    showMitigated,
    showFvgs,
    showLiquidity,
    showStructure,
    showSignals,
    theme,
  ]);

  const handleFitContent = () => {
    chartRef.current?.timeScale().fitContent();
    primitiveRef.current?.updateAllViews();
  };

  const isLight = theme === 'light';
  const plan = analysis.tradePlan;
  const planState = formatTechnicalState(plan.action);

  const planBadgeCls =
    plan.action === 'BUY'
      ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-400'
      : plan.action === 'SELL'
        ? 'border-rose-500/50 bg-rose-500/20 text-rose-400'
        : 'border-amber-500/50 bg-amber-500/20 text-amber-400';

  const planCardCls =
    plan.action === 'BUY'
      ? 'border-emerald-500/35 bg-emerald-500/5'
      : plan.action === 'SELL'
        ? 'border-rose-500/35 bg-rose-500/5'
        : 'border-amber-500/35 bg-amber-500/5';

  return (
    <div
      className={
        expanded
          ? `fixed inset-4 z-50 flex flex-col rounded-xl border p-3 shadow-2xl ${
              isLight
                ? 'border-slate-300 bg-white'
                : 'border-[#243047] bg-[#05070a]'
            }`
          : 'flex flex-col'
      }
    >
      {/* Layer Toggle Bar */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Dedicated Setup Zones Toggle */}
          <button
            type="button"
            onClick={() => setShowSignals((prev) => !prev)}
            aria-pressed={showSignals}
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] font-bold transition ${
              showSignals
                ? plan.action === 'BUY'
                  ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-400'
                  : plan.action === 'SELL'
                    ? 'border-rose-500/60 bg-rose-500/20 text-rose-400'
                    : 'border-amber-500/60 bg-amber-500/20 text-amber-400'
                : isLight
                  ? 'border-slate-200 bg-slate-50 text-slate-500 hover:text-slate-700'
                  : 'border-[#1c2536] bg-[#0a0f18] text-slate-500 hover:text-slate-300'
            }`}
          >
            <Compass className="h-3 w-3" aria-hidden="true" />
            <span>Setup Zones</span>
          </button>

          {(
            [
              ['Order Blocks', showOrderBlocks, setShowOrderBlocks, 'emerald'],
              ['Mitigated', showMitigated, setShowMitigated, 'slate'],
              ['FVGs', showFvgs, setShowFvgs, 'cyan'],
              ['Liquidity', showLiquidity, setShowLiquidity, 'amber'],
              ['BOS / CHoCH', showStructure, setShowStructure, 'cyan'],
            ] as const
          ).map(([label, active, setter, tone]) => {
            const activeCls =
              tone === 'emerald'
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-400'
                : tone === 'amber'
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-400'
                  : tone === 'cyan'
                    ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-400'
                    : 'border-slate-500/50 bg-slate-500/15 text-slate-300';

            return (
              <button
                key={label}
                type="button"
                onClick={() => setter(!active)}
                className={`rounded border px-2 py-0.5 font-mono text-[10px] font-medium transition ${
                  active
                    ? activeCls
                    : isLight
                      ? 'border-slate-200 bg-slate-50 text-slate-500 hover:text-slate-700'
                      : 'border-[#1c2536] bg-[#0a0f18] text-slate-500 hover:text-slate-300'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <span
            data-testid="chart-source-pill"
            className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
              dataSource === 'live'
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                : dataSource === 'csv'
                  ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                dataSource === 'live'
                  ? 'animate-pulse bg-emerald-400'
                  : dataSource === 'csv'
                    ? 'bg-cyan-400'
                    : 'bg-amber-400'
              }`}
            />
            <span>
              {dataSource === 'live'
                ? 'LIVE NSE'
                : dataSource === 'csv'
                  ? 'CSV IMPORT'
                  : 'SIMULATED'}{' '}
              · Last Bar{' '}
              {formatLastBarIst(lastCandleTime ?? candles[candles.length - 1]?.time ?? 0)}
            </span>
          </span>

          <button
            type="button"
            onClick={handleFitContent}
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] ${
              isLight
                ? 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-400'
                : 'border-[#1c2536] bg-[#0a0f18] text-slate-300 hover:border-slate-500'
            }`}
            title="Fit visible chart range"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Fit</span>
          </button>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] ${
              isLight
                ? 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-400'
                : 'border-[#1c2536] bg-[#0a0f18] text-slate-300 hover:border-slate-500'
            }`}
            aria-label={expanded ? 'Exit fullscreen chart' : 'Expand chart'}
            title={expanded ? 'Exit fullscreen chart' : 'Expand chart'}
          >
            {expanded ? (
              <Minimize2 className="h-3 w-3" />
            ) : (
              <Maximize2 className="h-3 w-3" />
            )}
          </button>
        </div>
      </div>

      {/* Signal & Projection Banner */}
      {showSignals && (
        <div
          className={`mb-2 rounded-lg border px-3 py-2 ${planCardCls}`}
          data-testid="signal-projection-banner"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded border px-2 py-0.5 font-mono text-xs font-extrabold tracking-wide ${planBadgeCls}`}
              >
                {planState.badge}
              </span>
              <span className="rounded bg-[var(--ob-pill-bg)] px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-[var(--ob-text)]">
                Confidence {plan.confidence}%
              </span>
              <span className="text-xs font-semibold text-[var(--ob-text)]">
                {plan.headline}
              </span>
            </div>

            <span className="font-mono text-[10px] text-[var(--ob-text-subtle)]">
              Objective SMC technical scanner · Educational analytics only · Not SEBI investment advice
            </span>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {plan.reasons.map((r) => (
                <span
                  key={r}
                  className="rounded border border-[var(--ob-border)] bg-[var(--ob-card)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--ob-text-muted)]"
                >
                  {r}
                </span>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums">
              <span className="text-[var(--ob-text-muted)]">
                Ref Zone{' '}
                <strong className="text-[var(--ob-text)]">
                  ₹{plan.entryZone.low.toFixed(1)}–₹{plan.entryZone.high.toFixed(1)}
                </strong>
              </span>
              <span className="text-rose-400">
                Invalidation <strong>₹{plan.stopLoss.toFixed(1)}</strong>
              </span>
              <span className="text-emerald-400">
                Ref T1 <strong>₹{plan.tp1.toFixed(1)}</strong>
              </span>
              <span className="text-emerald-300">
                Ref T2 <strong>₹{plan.tp2.toFixed(1)}</strong>
              </span>
              <span className="text-amber-400">
                R:R <strong>1:{plan.riskReward.toFixed(1)}</strong>
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Canvas Container */}
      <div
        ref={containerRef}
        className={`w-full overflow-hidden rounded-lg border ${
          isLight
            ? 'border-slate-200 bg-white'
            : 'border-[#1c2536] bg-[#05070a]'
        } ${expanded ? 'flex-1 min-h-[420px]' : heightClass}`}
      />
    </div>
  );
}

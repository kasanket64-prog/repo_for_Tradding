import { analyzeSmc } from '@/lib/smc/detector';
import type { Candle, Timeframe } from '@/lib/smc/types';
import type {
  BacktestConfig,
  BacktestExitReason,
  BacktestResult,
  BacktestTrade,
  EquityPoint,
} from './types';

export const DEFAULT_BACKTEST_CONFIG: BacktestConfig = {
  slippageBps: 5,
  minConfidence: 55,
  targetMode: 'TP1',
  maxHoldBars: 24,
  initialCapital: 100_000,
  warmupBars: 35,
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function round2(val: number): number {
  return Number(val.toFixed(2));
}

interface PendingPosition {
  direction: 'bullish' | 'bearish';
  signalBarIndex: number;
  signalTime: number;
  entryBarIndex: number;
  entryTime: number;
  rawEntryPrice: number;
  entryPrice: number;
  stopLoss: number;
  targetPrice: number;
  confidence: number;
  reason: string;
}

/**
 * Zero-lookahead historical backtester for the SMC Order Block setup detector.
 * At each bar i, analyzeSmc receives strictly candles[0..i] with future bars hidden,
 * fills entry on bar i + 1 open with adverse slippage, and checks conservative SL-first exits.
 */
export function runOrderBlockBacktest(
  candles: Candle[],
  meta: {
    symbol: string;
    timeframe: Timeframe;
    dataSource: 'SIMULATION' | 'CSV IMPORT';
  },
  overrides: Partial<BacktestConfig> = {},
): BacktestResult {
  const cfg: BacktestConfig = {
    slippageBps: clamp(overrides.slippageBps ?? DEFAULT_BACKTEST_CONFIG.slippageBps, 0, 100),
    minConfidence: clamp(overrides.minConfidence ?? DEFAULT_BACKTEST_CONFIG.minConfidence, 40, 95),
    targetMode: overrides.targetMode === 'TP2' ? 'TP2' : 'TP1',
    maxHoldBars: clamp(Math.floor(overrides.maxHoldBars ?? DEFAULT_BACKTEST_CONFIG.maxHoldBars), 2, 120),
    initialCapital: Math.max(10_000, overrides.initialCapital ?? DEFAULT_BACKTEST_CONFIG.initialCapital),
    warmupBars: clamp(Math.floor(overrides.warmupBars ?? DEFAULT_BACKTEST_CONFIG.warmupBars), 15, 80),
  };

  const slip = cfg.slippageBps / 10_000;
  const effectiveWarmup = Math.min(cfg.warmupBars, Math.max(12, candles.length - 4));

  if (candles.length < effectiveWarmup + 3) {
    return {
      symbol: meta.symbol.toUpperCase(),
      timeframe: meta.timeframe,
      dataSource: meta.dataSource,
      config: cfg,
      metrics: {
        barsTested: candles.length,
        totalTrades: 0,
        wins: 0,
        losses: 0,
        winRatePct: 0,
        netReturnPct: 0,
        profitFactor: 0,
        expectancyPct: 0,
        avgRMultiple: 0,
        maxDrawdownPct: 0,
        totalSlippageCostPct: 0,
        initialCapital: cfg.initialCapital,
        finalEquity: cfg.initialCapital,
      },
      equityCurve: candles[0]
        ? [
            {
              barIndex: 0,
              time: candles[0].time,
              equity: cfg.initialCapital,
              drawdownPct: 0,
            },
          ]
        : [],
      trades: [],
      zeroLookaheadVerified: true,
      ranAt: Date.now(),
    };
  }

  let equity = cfg.initialCapital;
  let peakEquity = cfg.initialCapital;
  let maxDrawdownPct = 0;

  const equityCurve: EquityPoint[] = [
    {
      barIndex: effectiveWarmup,
      time: candles[effectiveWarmup].time,
      equity: round2(equity),
      drawdownPct: 0,
    },
  ];
  const trades: BacktestTrade[] = [];
  let active: PendingPosition | null = null;

  for (let i = effectiveWarmup; i < candles.length; i++) {
    const bar = candles[i];

    // 1. Evaluate open trade on bar i using conservative SL-before-Target ordering
    if (active) {
      let exitReason: BacktestExitReason | null = null;
      let rawExit = bar.close;

      if (active.direction === 'bullish') {
        if (bar.low <= active.stopLoss) {
          exitReason = 'STOP_LOSS';
          rawExit = Math.min(bar.open, active.stopLoss);
        } else if (bar.high >= active.targetPrice) {
          exitReason = 'TARGET';
          rawExit = Math.max(bar.open, active.targetPrice);
        } else if (i - active.entryBarIndex >= cfg.maxHoldBars) {
          exitReason = 'MAX_HOLD';
          rawExit = bar.close;
        } else if (i === candles.length - 1) {
          exitReason = 'EOD';
          rawExit = bar.close;
        }
      } else {
        if (bar.high >= active.stopLoss) {
          exitReason = 'STOP_LOSS';
          rawExit = Math.max(bar.open, active.stopLoss);
        } else if (bar.low <= active.targetPrice) {
          exitReason = 'TARGET';
          rawExit = Math.min(bar.open, active.targetPrice);
        } else if (i - active.entryBarIndex >= cfg.maxHoldBars) {
          exitReason = 'MAX_HOLD';
          rawExit = bar.close;
        } else if (i === candles.length - 1) {
          exitReason = 'EOD';
          rawExit = bar.close;
        }
      }

      if (exitReason) {
        const exitPrice = round2(
          active.direction === 'bullish'
            ? rawExit * (1 - slip)
            : rawExit * (1 + slip),
        );

        const grossReturnPct =
          active.direction === 'bullish'
            ? ((rawExit - active.rawEntryPrice) / active.rawEntryPrice) * 100
            : ((active.rawEntryPrice - rawExit) / active.rawEntryPrice) * 100;

        const returnPct =
          active.direction === 'bullish'
            ? ((exitPrice - active.entryPrice) / active.entryPrice) * 100
            : ((active.entryPrice - exitPrice) / active.entryPrice) * 100;

        const slippageCostPct = Math.max(0, grossReturnPct - returnPct);
        const riskDist = Math.abs(active.entryPrice - active.stopLoss);
        const rewardDist =
          active.direction === 'bullish'
            ? exitPrice - active.entryPrice
            : active.entryPrice - exitPrice;
        const rMultiple = riskDist > 0 ? rewardDist / riskDist : 0;

        const prevEquity = equity;
        equity = round2(equity * (1 + returnPct / 100));
        peakEquity = Math.max(peakEquity, equity);
        const ddPct = peakEquity > 0 ? ((peakEquity - equity) / peakEquity) * 100 : 0;
        maxDrawdownPct = Math.max(maxDrawdownPct, ddPct);

        trades.push({
          id: `trd-${trades.length + 1}-${active.entryBarIndex}`,
          direction: active.direction,
          signalBarIndex: active.signalBarIndex,
          signalTime: active.signalTime,
          entryBarIndex: active.entryBarIndex,
          entryTime: active.entryTime,
          exitBarIndex: i,
          exitTime: bar.time,
          rawEntryPrice: round2(active.rawEntryPrice),
          entryPrice: active.entryPrice,
          exitPrice,
          stopLoss: round2(active.stopLoss),
          targetPrice: round2(active.targetPrice),
          confidence: active.confidence,
          reason: active.reason,
          exitReason,
          returnPct: round2(returnPct),
          slippageCostPct: round2(slippageCostPct),
          rMultiple: round2(rMultiple),
          pnlAmount: round2(equity - prevEquity),
          equityAfter: equity,
        });

        equityCurve.push({
          barIndex: i,
          time: bar.time,
          equity,
          drawdownPct: round2(ddPct),
        });

        active = null;
      }
    }

    // 2. Evaluate new setup strictly from visible history candles[0..i]
    if (!active && i < candles.length - 1) {
      const visibleSlice = candles.slice(0, i + 1);
      const analysis = analyzeSmc(visibleSlice, undefined, meta.timeframe);
      const plan = analysis.tradePlan;

      if (
        (plan.action === 'BUY' || plan.action === 'SELL') &&
        plan.confidence >= cfg.minConfidence
      ) {
        const nextBar = candles[i + 1];
        const direction = plan.action === 'BUY' ? 'bullish' : 'bearish';
        const targetPrice = cfg.targetMode === 'TP2' ? plan.tp2 : plan.tp1;
        const rawEntry = Math.max(0.05, nextBar.open);
        const entryPrice = round2(
          direction === 'bullish' ? rawEntry * (1 + slip) : rawEntry * (1 - slip),
        );

        const validBracket =
          direction === 'bullish'
            ? plan.stopLoss < entryPrice && targetPrice > entryPrice
            : plan.stopLoss > entryPrice && targetPrice < entryPrice;

        if (validBracket) {
          active = {
            direction,
            signalBarIndex: i,
            signalTime: bar.time,
            entryBarIndex: i + 1,
            entryTime: nextBar.time,
            rawEntryPrice: rawEntry,
            entryPrice,
            stopLoss: plan.stopLoss,
            targetPrice,
            confidence: plan.confidence,
            reason: plan.reasons[0] ?? plan.headline,
          };
        }
      }
    }
  }

  const totalTrades = trades.length;
  const wins = trades.filter((t) => t.returnPct > 0).length;
  const losses = trades.filter((t) => t.returnPct <= 0).length;
  const winRatePct = totalTrades > 0 ? round2((wins / totalTrades) * 100) : 0;

  const grossProfit = trades
    .filter((t) => t.pnlAmount > 0)
    .reduce((sum, t) => sum + t.pnlAmount, 0);
  const grossLoss = Math.abs(
    trades
      .filter((t) => t.pnlAmount < 0)
      .reduce((sum, t) => sum + t.pnlAmount, 0),
  );

  const profitFactor =
    grossLoss > 0 ? round2(grossProfit / grossLoss) : grossProfit > 0 ? 9.99 : 0;

  const netReturnPct = round2(
    ((equity - cfg.initialCapital) / cfg.initialCapital) * 100,
  );
  const expectancyPct =
    totalTrades > 0
      ? round2(trades.reduce((s, t) => s + t.returnPct, 0) / totalTrades)
      : 0;
  const avgRMultiple =
    totalTrades > 0
      ? round2(trades.reduce((s, t) => s + t.rMultiple, 0) / totalTrades)
      : 0;
  const totalSlippageCostPct = round2(
    trades.reduce((s, t) => s + t.slippageCostPct, 0),
  );

  return {
    symbol: meta.symbol.toUpperCase(),
    timeframe: meta.timeframe,
    dataSource: meta.dataSource,
    config: cfg,
    metrics: {
      barsTested: candles.length,
      totalTrades,
      wins,
      losses,
      winRatePct,
      netReturnPct,
      profitFactor,
      expectancyPct,
      avgRMultiple,
      maxDrawdownPct: round2(maxDrawdownPct),
      totalSlippageCostPct,
      initialCapital: cfg.initialCapital,
      finalEquity: round2(equity),
    },
    equityCurve,
    trades,
    zeroLookaheadVerified: true,
    ranAt: Date.now(),
  };
}

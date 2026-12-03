import { computeVwap } from './indicators';
import type {
  Candle,
  ChartSignal,
  OrderBlock,
  SmcAnalysis,
  TradeAction,
  TradePlan,
} from './types';

type BaseSmcAnalysis = Omit<SmcAnalysis, 'tradeSignals' | 'tradePlan'>;

function roundPrice(val: number): number {
  return Number(Math.max(0.05, val).toFixed(2));
}

function emptyHoldPlan(): TradePlan {
  return {
    action: 'HOLD',
    confidence: 50,
    headline: 'Wait for Order Block retest or structural break',
    reasons: ['Insufficient candle history'],
    entryZone: { low: 0, high: 0 },
    stopLoss: 0,
    tp1: 0,
    tp2: 0,
    riskReward: 1.0,
  };
}

/**
 * Generates zero-lookahead historical BUY / SELL / HOLD markers and a live technical TradePlan.
 */
export function generateTradeSignals(
  candles: Candle[],
  analysis: BaseSmcAnalysis,
): { tradeSignals: ChartSignal[]; tradePlan: TradePlan } {
  const n = candles.length;
  if (n === 0) {
    return { tradeSignals: [], tradePlan: emptyHoldPlan() };
  }

  const lastBar = candles[n - 1];
  const ltp = lastBar.close;
  const atr = Math.max(analysis.atr || ltp * 0.006, 0.05);
  const vwap = computeVwap(candles, 80);

  // Build quick lookup maps for structure breaks & reclaimed sweeps by time
  const breakByIdx = new Map(analysis.structureBreaks.map((sb) => [sb.index, sb]));
  const sweepByTime = new Map<number, { side: 'buy_side' | 'sell_side'; kind: string }>();
  for (const pool of analysis.liquidityPools) {
    if (pool.sweepReclaimed && pool.sweptTime) {
      sweepByTime.set(pool.sweptTime, { side: pool.side, kind: pool.kind });
    }
  }

  // 1. Historical BUY / SELL / HOLD markers with minimum 6-bar cooldown
  const rawSignals: ChartSignal[] = [];
  let lastSignalIndex = -10;

  for (let i = 3; i < n; i++) {
    const bar = candles[i];
    if (i - lastSignalIndex < 6) continue;

    // Only consider OBs already formed before bar i (zero lookahead)
    const activeBullObs = analysis.orderBlocks.filter(
      (ob) => ob.direction === 'bullish' && ob.createdIndex + 2 <= i,
    );
    const activeBearObs = analysis.orderBlocks.filter(
      (ob) => ob.direction === 'bearish' && ob.createdIndex + 2 <= i,
    );

    const bullRetest = activeBullObs.find(
      (ob) =>
        bar.low <= ob.top * 1.0015 &&
        bar.close >= bar.open &&
        bar.close >= ob.bottom,
    );
    const bearRetest = activeBearObs.find(
      (ob) =>
        bar.high >= ob.bottom * 0.9985 &&
        bar.close <= bar.open &&
        bar.close <= ob.top,
    );

    const sb = breakByIdx.get(i);
    const sweep = sweepByTime.get(bar.time);

    if (bullRetest) {
      rawSignals.push({
        id: `sig-${i}-buy-ob`,
        index: i,
        time: bar.time,
        action: 'BUY',
        price: bar.low,
        confidence: Math.min(96, Math.max(68, bullRetest.strengthScore)),
        reason: 'Bullish OB retest bounce',
      });
      lastSignalIndex = i;
      continue;
    }

    if (bearRetest) {
      rawSignals.push({
        id: `sig-${i}-sell-ob`,
        index: i,
        time: bar.time,
        action: 'SELL',
        price: bar.high,
        confidence: Math.min(96, Math.max(68, bearRetest.strengthScore)),
        reason: 'Bearish OB retest rejection',
      });
      lastSignalIndex = i;
      continue;
    }

    if (sweep?.side === 'sell_side') {
      rawSignals.push({
        id: `sig-${i}-buy-sweep`,
        index: i,
        time: bar.time,
        action: 'BUY',
        price: bar.low,
        confidence: 78,
        reason: `${sweep.kind} sell-side sweep reclaim`,
      });
      lastSignalIndex = i;
      continue;
    }

    if (sweep?.side === 'buy_side') {
      rawSignals.push({
        id: `sig-${i}-sell-sweep`,
        index: i,
        time: bar.time,
        action: 'SELL',
        price: bar.high,
        confidence: 78,
        reason: `${sweep.kind} buy-side sweep reclaim`,
      });
      lastSignalIndex = i;
      continue;
    }

    if (sb?.kind === 'CHoCH') {
      rawSignals.push({
        id: `sig-${i}-${sb.direction === 'bullish' ? 'buy' : 'sell'}-choch`,
        index: i,
        time: bar.time,
        action: sb.direction === 'bullish' ? 'BUY' : 'SELL',
        price: sb.direction === 'bullish' ? bar.low : bar.high,
        confidence: 74,
        reason: `${sb.direction === 'bullish' ? 'Bullish' : 'Bearish'} CHoCH confirmation`,
      });
      lastSignalIndex = i;
      continue;
    }

    // Periodic HOLD checkpoint when >= 14 bars passed in low-momentum chop away from OBs
    const isSmallBody = Math.abs(bar.close - bar.open) < atr * 0.9;
    const recentObCreated = [...activeBullObs, ...activeBearObs].some(
      (ob) => i - ob.createdIndex <= 5,
    );
    if (i - lastSignalIndex >= 14 && !sb && isSmallBody && !recentObCreated) {
      const nearAnyOb = [...activeBullObs, ...activeBearObs].some((ob) => {
        if (ob.status === 'invalidated') return false;
        const dist =
          bar.close > ob.top
            ? (bar.close - ob.top) / bar.close
            : bar.close < ob.bottom
              ? (ob.bottom - bar.close) / bar.close
              : 0;
        return dist <= 0.01;
      });

      if (!nearAnyOb) {
        rawSignals.push({
          id: `sig-${i}-hold`,
          index: i,
          time: bar.time,
          action: 'HOLD',
          price: bar.high,
          confidence: 62,
          reason: 'Mid-range chop — wait for OB zone',
        });
        lastSignalIndex = i;
      }
    }
  }

  const tradeSignals = rawSignals
    .slice(-20)
    .sort((a, b) => a.time - b.time);

  // 2. Live Current Technical TradePlan evaluated at the latest candle
  let bullScore = 0;
  let bearScore = 0;
  const bullReasons: string[] = [];
  const bearReasons: string[] = [];

  const distanceToObPct = (ob: OrderBlock): number => {
    if (ltp >= ob.bottom && ltp <= ob.top) return 0;
    return ltp > ob.top ? ((ltp - ob.top) / ltp) * 100 : ((ob.bottom - ltp) / ltp) * 100;
  };

  const liveBullObs = analysis.orderBlocks
    .filter(
      (ob) =>
        ob.direction === 'bullish' &&
        (ob.status === 'retesting' || ob.status === 'unmitigated'),
    )
    .sort((a, b) => distanceToObPct(a) - distanceToObPct(b));

  const liveBearObs = analysis.orderBlocks
    .filter(
      (ob) =>
        ob.direction === 'bearish' &&
        (ob.status === 'retesting' || ob.status === 'unmitigated'),
    )
    .sort((a, b) => distanceToObPct(a) - distanceToObPct(b));

  const bestBullOb = liveBullObs[0];
  const bestBearOb = liveBearObs[0];

  if (bestBullOb) {
    const dist = distanceToObPct(bestBullOb);
    if (bestBullOb.status === 'retesting') {
      bullScore += 38;
      bullReasons.push(
        `Retesting Bullish OB (₹${bestBullOb.bottom.toFixed(1)}–₹${bestBullOb.top.toFixed(1)})`,
      );
    } else if (dist <= 0.6) {
      bullScore += 22;
      bullReasons.push(`Near Bullish OB (${dist.toFixed(2)}% away)`);
    }
  }

  if (bestBearOb) {
    const dist = distanceToObPct(bestBearOb);
    if (bestBearOb.status === 'retesting') {
      bearScore += 38;
      bearReasons.push(
        `Retesting Bearish OB (₹${bestBearOb.bottom.toFixed(1)}–₹${bestBearOb.top.toFixed(1)})`,
      );
    } else if (dist <= 0.6) {
      bearScore += 22;
      bearReasons.push(`Near Bearish OB (${dist.toFixed(2)}% away)`);
    }
  }

  if (analysis.trend === 'bullish') {
    bullScore += 18;
    bullReasons.push('Bullish market structure');
  } else if (analysis.trend === 'bearish') {
    bearScore += 18;
    bearReasons.push('Bearish market structure');
  }

  const latestBreak =
    analysis.structureBreaks.length > 0
      ? analysis.structureBreaks[analysis.structureBreaks.length - 1]
      : null;
  if (latestBreak && n - 1 - latestBreak.index <= 15) {
    if (latestBreak.direction === 'bullish') {
      bullScore += 12;
      bullReasons.push(`Recent Bullish ${latestBreak.kind}`);
    } else {
      bearScore += 12;
      bearReasons.push(`Recent Bearish ${latestBreak.kind}`);
    }
  }

  if (ltp >= vwap) {
    bullScore += 10;
    bullReasons.push(`Holding above VWAP (₹${vwap.toFixed(1)})`);
  } else {
    bearScore += 10;
    bearReasons.push(`Trading below VWAP (₹${vwap.toFixed(1)})`);
  }

  const recentCutoffTime = candles[Math.max(0, n - 30)].time;
  const bullSweep = analysis.liquidityPools.find(
    (p) =>
      p.sweepReclaimed &&
      p.side === 'sell_side' &&
      (p.sweptTime ?? 0) >= recentCutoffTime,
  );
  const bearSweep = analysis.liquidityPools.find(
    (p) =>
      p.sweepReclaimed &&
      p.side === 'buy_side' &&
      (p.sweptTime ?? 0) >= recentCutoffTime,
  );

  if (bullSweep) {
    bullScore += 18;
    bullReasons.push(`${bullSweep.kind} sell-side sweep reclaimed`);
  }
  if (bearSweep) {
    bearScore += 18;
    bearReasons.push(`${bearSweep.kind} buy-side sweep reclaimed`);
  }

  if (analysis.rvol >= 1.3) {
    if (bullScore >= bearScore) {
      bullScore += 8;
      bullReasons.push(`Elevated RVOL ${analysis.rvol.toFixed(1)}x`);
    } else {
      bearScore += 8;
      bearReasons.push(`Elevated RVOL ${analysis.rvol.toFixed(1)}x`);
    }
  }

  let action: TradeAction = 'HOLD';
  if (bullScore >= 50 && bullScore - bearScore >= 14) {
    action = 'BUY';
  } else if (bearScore >= 50 && bearScore - bullScore >= 14) {
    action = 'SELL';
  }

  if (action === 'BUY') {
    const entryLow = bestBullOb ? bestBullOb.bottom : ltp - atr * 0.35;
    const entryHigh = bestBullOb ? bestBullOb.top : ltp + atr * 0.2;
    const rawStop = bestBullOb
      ? Math.min(bestBullOb.bottom - atr * 0.25, ltp - atr * 0.8)
      : ltp - atr * 1.2;
    const stopLoss = roundPrice(rawStop);
    const risk = Math.max(atr * 0.5, ltp - stopLoss);
    const tp1 = roundPrice(ltp + risk * 1.5);
    const tp2 = roundPrice(ltp + risk * 2.6);
    const confidence = Math.min(97, Math.max(55, bullScore));

    return {
      tradeSignals,
      tradePlan: {
        action: 'BUY',
        confidence,
        headline:
          bestBullOb?.status === 'retesting'
            ? 'Bullish OB retest active — upside continuation bias'
            : 'Bullish SMC alignment — look for pullbacks into demand',
        reasons: bullReasons.slice(0, 4),
        entryZone: { low: roundPrice(entryLow), high: roundPrice(entryHigh) },
        stopLoss,
        tp1,
        tp2,
        riskReward: Number(((tp2 - ltp) / Math.max(0.05, ltp - stopLoss)).toFixed(1)),
      },
    };
  }

  if (action === 'SELL') {
    const entryLow = bestBearOb ? bestBearOb.bottom : ltp - atr * 0.2;
    const entryHigh = bestBearOb ? bestBearOb.top : ltp + atr * 0.35;
    const rawStop = bestBearOb
      ? Math.max(bestBearOb.top + atr * 0.25, ltp + atr * 0.8)
      : ltp + atr * 1.2;
    const stopLoss = roundPrice(rawStop);
    const risk = Math.max(atr * 0.5, stopLoss - ltp);
    const tp1 = roundPrice(ltp - risk * 1.5);
    const tp2 = roundPrice(ltp - risk * 2.6);
    const confidence = Math.min(97, Math.max(55, bearScore));

    return {
      tradeSignals,
      tradePlan: {
        action: 'SELL',
        confidence,
        headline:
          bestBearOb?.status === 'retesting'
            ? 'Bearish OB rejection active — downside continuation bias'
            : 'Bearish SMC alignment — watch supply retests for short bias',
        reasons: bearReasons.slice(0, 4),
        entryZone: { low: roundPrice(entryLow), high: roundPrice(entryHigh) },
        stopLoss,
        tp1,
        tp2,
        riskReward: Number(((ltp - tp2) / Math.max(0.05, stopLoss - ltp)).toFixed(1)),
      },
    };
  }

  // HOLD fallback
  const holdReasons: string[] = [];
  if (bestBullOb) {
    holdReasons.push(
      `Wait for Bullish OB @ ₹${bestBullOb.bottom.toFixed(1)}–₹${bestBullOb.top.toFixed(1)}`,
    );
  }
  if (bestBearOb) {
    holdReasons.push(
      `Supply overhead @ ₹${bestBearOb.bottom.toFixed(1)}–₹${bestBearOb.top.toFixed(1)}`,
    );
  }
  if (Math.abs(bullScore - bearScore) < 14) {
    holdReasons.push('Mixed Bull/Bear SMC confluence — no clean edge');
  }
  if (holdReasons.length === 0) {
    holdReasons.push('Price mid-range — wait for liquidity sweep or OB retest');
  }

  return {
    tradeSignals,
    tradePlan: {
      action: 'HOLD',
      confidence: Math.max(45, Math.min(72, 70 - Math.abs(bullScore - bearScore))),
      headline: 'No high-conviction entry right now — hold / wait for zone',
      reasons: holdReasons.slice(0, 3),
      entryZone: {
        low: roundPrice(ltp - atr * 0.35),
        high: roundPrice(ltp + atr * 0.35),
      },
      stopLoss: roundPrice(ltp - atr * 1.2),
      tp1: roundPrice(ltp + atr * 1.5),
      tp2: roundPrice(ltp + atr * 2.6),
      riskReward: 1.5,
    },
  };
}

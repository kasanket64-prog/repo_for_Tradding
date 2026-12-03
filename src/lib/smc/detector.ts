import { computeAtr, computeRvol, detectSwings } from './indicators';
import { generateTradeSignals } from './signals';
import {
  DEFAULT_SCANNER_CONFIG,
  type Candle,
  type Direction,
  type FairValueGap,
  type LiquidityPool,
  type OrderBlock,
  type OrderBlockStatus,
  type ScannerConfig,
  type SmcAnalysis,
  type StructureBreak,
  type SwingPoint,
  type Timeframe,
  type TrendBias,
} from './types';

function detectStructureBreaks(
  candles: Candle[],
  swings: SwingPoint[],
  lookback: number,
): { structureBreaks: StructureBreak[]; trend: TrendBias } {
  const n = candles.length;
  const structureBreaks: StructureBreak[] = [];
  let trend: TrendBias = 'neutral';

  let swingCursor = 0;
  let lastSwingHigh: SwingPoint | null = null;
  let lastSwingLow: SwingPoint | null = null;
  const brokenHighIndices = new Set<number>();
  const brokenLowIndices = new Set<number>();

  for (let i = 0; i < n; i++) {
    // Only confirm swings whose right-hand lookback window is fully closed at bar i (zero lookahead).
    while (swingCursor < swings.length && swings[swingCursor].index + lookback <= i) {
      const s = swings[swingCursor];
      if (s.type === 'high') {
        lastSwingHigh = s;
      } else {
        lastSwingLow = s;
      }
      swingCursor++;
    }

    const close = candles[i].close;

    if (
      lastSwingHigh &&
      !brokenHighIndices.has(lastSwingHigh.index) &&
      close > lastSwingHigh.price
    ) {
      const kind = trend === 'bearish' ? 'CHoCH' : 'BOS';
      trend = 'bullish';
      brokenHighIndices.add(lastSwingHigh.index);
      structureBreaks.push({
        id: `sb-${i}-bull`,
        index: i,
        time: candles[i].time,
        kind,
        direction: 'bullish',
        brokenPrice: lastSwingHigh.price,
        closePrice: close,
      });
    }

    if (
      lastSwingLow &&
      !brokenLowIndices.has(lastSwingLow.index) &&
      close < lastSwingLow.price
    ) {
      const kind = trend === 'bullish' ? 'CHoCH' : 'BOS';
      trend = 'bearish';
      brokenLowIndices.add(lastSwingLow.index);
      structureBreaks.push({
        id: `sb-${i}-bear`,
        index: i,
        time: candles[i].time,
        kind,
        direction: 'bearish',
        brokenPrice: lastSwingLow.price,
        closePrice: close,
      });
    }
  }

  return { structureBreaks, trend };
}

function detectFairValueGaps(candles: Candle[], atr: number[]): FairValueGap[] {
  const fvgs: FairValueGap[] = [];
  const n = candles.length;

  for (let i = 2; i < n; i++) {
    const left = candles[i - 2];
    const right = candles[i];
    const refAtr = Math.max(atr[i - 1] || 0, 1e-6);

    if (right.low > left.high && right.low - left.high >= 0.15 * refAtr) {
      const bottom = left.high;
      const top = right.low;
      const mid = (top + bottom) / 2;
      let filled = false;
      for (let k = i + 1; k < n; k++) {
        if (candles[k].low <= mid) {
          filled = true;
          break;
        }
      }
      fvgs.push({
        id: `fvg-${i}-bull`,
        index: i - 1,
        time: candles[i - 1].time,
        direction: 'bullish',
        top,
        bottom,
        filled,
      });
    } else if (right.high < left.low && left.low - right.high >= 0.15 * refAtr) {
      const bottom = right.high;
      const top = left.low;
      const mid = (top + bottom) / 2;
      let filled = false;
      for (let k = i + 1; k < n; k++) {
        if (candles[k].high >= mid) {
          filled = true;
          break;
        }
      }
      fvgs.push({
        id: `fvg-${i}-bear`,
        index: i - 1,
        time: candles[i - 1].time,
        direction: 'bearish',
        top,
        bottom,
        filled,
      });
    }
  }

  return fvgs;
}

interface RawCandidateOb {
  direction: Direction;
  createdIndex: number;
  dispIndex: number;
  createdTime: number;
  top: number;
  bottom: number;
  mid: number;
  displacementAtr: number;
  hasFvg: boolean;
  hasBos: boolean;
  rvol: number;
  preScore: number;
}

function detectOrderBlocks(
  candles: Candle[],
  atr: number[],
  rvol: number[],
  fvgs: FairValueGap[],
  structureBreaks: StructureBreak[],
  cfg: ScannerConfig,
): OrderBlock[] {
  const n = candles.length;
  const candidates: RawCandidateOb[] = [];

  for (let i = 1; i < n; i++) {
    const c = candles[i];
    const barAtr = Math.max(atr[i] || 1e-6, 1e-6);
    const body = c.close - c.open;
    const singleBodyAtr = Math.abs(body) / barAtr;

    let twoBarBodyAtr = 0;
    let twoBarDir: Direction | null = null;
    if (i >= 2) {
      const prev = candles[i - 1];
      const prevBody = prev.close - prev.open;
      if (body * prevBody > 0) {
        const netMove = c.close - prev.open;
        twoBarBodyAtr = Math.abs(netMove) / barAtr;
        twoBarDir = netMove > 0 ? 'bullish' : 'bearish';
      }
    }

    let dispDir: Direction | null = null;
    let displacementAtr = 0;

    if (singleBodyAtr >= cfg.displacementAtrMult) {
      dispDir = body > 0 ? 'bullish' : 'bearish';
      displacementAtr = singleBodyAtr;
    } else if (twoBarDir && twoBarBodyAtr >= cfg.displacementAtrMult + 0.35) {
      dispDir = twoBarDir;
      displacementAtr = twoBarBodyAtr;
    }

    if (!dispDir) continue;

    // Locate the last opposing candle up to 5 bars prior to displacement.
    let obIdx = -1;
    const minSearch = Math.max(0, i - 5);
    for (let k = i - 1; k >= minSearch; k--) {
      const ck = candles[k];
      if (dispDir === 'bullish' && ck.close < ck.open) {
        obIdx = k;
        break;
      }
      if (dispDir === 'bearish' && ck.close > ck.open) {
        obIdx = k;
        break;
      }
    }

    if (obIdx === -1) continue;

    const obCandle = candles[obIdx];
    const top = obCandle.high;
    const bottom = obCandle.low;
    if (top <= bottom) continue;

    const mid = (top + bottom) / 2;
    const hasFvg = fvgs.some(
      (f) => f.direction === dispDir && f.index >= obIdx && f.index <= i + 2,
    );
    const hasBos = structureBreaks.some(
      (sb) => sb.direction === dispDir && sb.index >= obIdx && sb.index <= i + 4,
    );

    if (cfg.requireFvg && !hasFvg) continue;

    const dispRvol = Math.max(rvol[i] ?? 1, rvol[obIdx] ?? 1);
    const preScore =
      Math.min(35, displacementAtr * 16) +
      (hasFvg ? 20 : 0) +
      (hasBos ? 20 : 0) +
      Math.min(15, Math.max(0, (dispRvol - 0.8) * 10));

    candidates.push({
      direction: dispDir,
      createdIndex: obIdx,
      dispIndex: i,
      createdTime: obCandle.time,
      top,
      bottom,
      mid,
      displacementAtr: Number(displacementAtr.toFixed(2)),
      hasFvg,
      hasBos,
      rvol: Number(dispRvol.toFixed(2)),
      preScore,
    });
  }

  // Deduplicate overlapping same-direction OBs created within 3 bars, keeping highest preScore.
  const deduped: RawCandidateOb[] = [];
  for (const cand of candidates) {
    const existingIdx = deduped.findIndex(
      (d) =>
        d.direction === cand.direction &&
        Math.abs(d.createdIndex - cand.createdIndex) <= 3 &&
        Math.max(d.bottom, cand.bottom) <= Math.min(d.top, cand.top),
    );
    if (existingIdx === -1) {
      deduped.push(cand);
    } else if (cand.preScore > deduped[existingIdx].preScore) {
      deduped[existingIdx] = cand;
    }
  }

  const evaluated: OrderBlock[] = deduped.map((cand) => {
    const startEval = Math.max(cand.createdIndex + 2, cand.dispIndex + 1);
    let invalidated = false;
    let touches = 0;
    let dippedMid = false;
    let mitigatedTime: number | undefined;
    let retestingRecent = false;

    for (let j = startEval; j < n; j++) {
      const bar = candles[j];
      if (cand.direction === 'bullish') {
        if (bar.close < cand.bottom) {
          invalidated = true;
          mitigatedTime = bar.time;
          break;
        }
        const touched = bar.low <= cand.top;
        if (touched) {
          touches++;
          if (bar.low <= cand.mid) {
            dippedMid = true;
            mitigatedTime ??= bar.time;
          }
        }
        if (
          j >= n - 2 &&
          bar.low <= cand.top * 1.0015 &&
          bar.close >= cand.bottom
        ) {
          retestingRecent = true;
        }
      } else {
        if (bar.close > cand.top) {
          invalidated = true;
          mitigatedTime = bar.time;
          break;
        }
        const touched = bar.high >= cand.bottom;
        if (touched) {
          touches++;
          if (bar.high >= cand.mid) {
            dippedMid = true;
            mitigatedTime ??= bar.time;
          }
        }
        if (
          j >= n - 2 &&
          bar.high >= cand.bottom * 0.9985 &&
          bar.close <= cand.top
        ) {
          retestingRecent = true;
        }
      }
    }

    let status: OrderBlockStatus;
    if (invalidated) {
      status = 'invalidated';
    } else if (retestingRecent) {
      status = 'retesting';
    } else if (dippedMid) {
      status = 'mitigated';
    } else {
      status = 'unmitigated';
    }

    const activeBonus = status === 'unmitigated' || status === 'retesting' ? 10 : 0;
    const strengthScore = Math.max(
      0,
      Math.min(100, Math.round(cand.preScore + activeBonus)),
    );

    return {
      id: `ob-${cand.createdIndex}-${cand.direction}`,
      direction: cand.direction,
      createdIndex: cand.createdIndex,
      createdTime: cand.createdTime,
      top: Number(cand.top.toFixed(2)),
      bottom: Number(cand.bottom.toFixed(2)),
      mid: Number(cand.mid.toFixed(2)),
      displacementAtr: cand.displacementAtr,
      hasFvg: cand.hasFvg,
      hasBos: cand.hasBos,
      rvol: cand.rvol,
      status,
      touches,
      mitigatedTime,
      strengthScore,
    };
  });

  // Sort newest first; keep up to maxActiveObs active zones plus up to 3 recent mitigated/invalidated zones.
  evaluated.sort((a, b) => b.createdIndex - a.createdIndex);
  const active = evaluated
    .filter((ob) => ob.status === 'unmitigated' || ob.status === 'retesting')
    .slice(0, cfg.maxActiveObs);
  const historical = evaluated
    .filter((ob) => ob.status === 'mitigated' || ob.status === 'invalidated')
    .slice(0, Math.max(2, Math.floor(cfg.maxActiveObs / 2)));

  return [...active, ...historical].sort((a, b) => b.createdIndex - a.createdIndex);
}

function evaluateSweep(
  candles: Candle[],
  price: number,
  side: 'buy_side' | 'sell_side',
  startAfterIndex: number,
): { swept: boolean; sweptTime?: number; sweepReclaimed: boolean } {
  let swept = false;
  let sweptTime: number | undefined;
  let sweptIdx = -1;
  let sweepReclaimed = false;

  for (let j = startAfterIndex; j < candles.length; j++) {
    const bar = candles[j];
    if (!swept) {
      if (side === 'buy_side' && bar.high > price) {
        swept = true;
        sweptTime = bar.time;
        sweptIdx = j;
        if (bar.close < price) {
          sweepReclaimed = true;
        }
      } else if (side === 'sell_side' && bar.low < price) {
        swept = true;
        sweptTime = bar.time;
        sweptIdx = j;
        if (bar.close > price) {
          sweepReclaimed = true;
        }
      }
    } else if (!sweepReclaimed && j <= sweptIdx + 2) {
      if (side === 'buy_side' && bar.close < price) {
        sweepReclaimed = true;
      } else if (side === 'sell_side' && bar.close > price) {
        sweepReclaimed = true;
      }
    }
  }

  return { swept, sweptTime, sweepReclaimed };
}

function detectLiquidityPools(
  candles: Candle[],
  swings: SwingPoint[],
  tolerancePct: number,
): LiquidityPool[] {
  const pools: LiquidityPool[] = [];

  const clusterSwings = (
    subset: SwingPoint[],
    kind: 'EQH' | 'EQL',
    side: 'buy_side' | 'sell_side',
  ) => {
    const clusters: SwingPoint[][] = [];

    for (const s of subset) {
      let matched = false;
      for (const cl of clusters) {
        const mean = cl.reduce((acc, item) => acc + item.price, 0) / cl.length;
        const diffPct = (Math.abs(s.price - mean) / Math.max(mean, 1e-6)) * 100;
        if (diffPct <= tolerancePct) {
          cl.push(s);
          matched = true;
          break;
        }
      }
      if (!matched) {
        clusters.push([s]);
      }
    }

    clusters.forEach((cl, idx) => {
      if (cl.length < 2) return;
      const avgPrice = Number(
        (cl.reduce((acc, item) => acc + item.price, 0) / cl.length).toFixed(2),
      );
      const lastTouchIdx = cl[cl.length - 1].index;
      const sweep = evaluateSweep(candles, avgPrice, side, lastTouchIdx + 1);
      pools.push({
        id: `liq-${kind.toLowerCase()}-${idx}-${lastTouchIdx}`,
        kind,
        side,
        price: avgPrice,
        startTime: cl[0].time,
        touchTimes: cl.map((item) => item.time),
        touchCount: cl.length,
        swept: sweep.swept,
        sweptTime: sweep.sweptTime,
        sweepReclaimed: sweep.sweepReclaimed,
      });
    });
  };

  const highs = swings.filter((s) => s.type === 'high');
  const lows = swings.filter((s) => s.type === 'low');

  clusterSwings(highs, 'EQH', 'buy_side');
  clusterSwings(lows, 'EQL', 'sell_side');

  // Prior-session high/low extracted from the opening 40% of the series when long enough.
  if (candles.length >= 40) {
    const splitIdx = Math.floor(candles.length * 0.4);
    let pdh = -Infinity;
    let pdhTime = candles[0].time;
    let pdl = Infinity;
    let pdlTime = candles[0].time;

    for (let i = 0; i < splitIdx; i++) {
      if (candles[i].high > pdh) {
        pdh = candles[i].high;
        pdhTime = candles[i].time;
      }
      if (candles[i].low < pdl) {
        pdl = candles[i].low;
        pdlTime = candles[i].time;
      }
    }

    const pdhSweep = evaluateSweep(candles, pdh, 'buy_side', splitIdx);
    pools.push({
      id: `liq-pdh-${splitIdx}`,
      kind: 'PDH',
      side: 'buy_side',
      price: Number(pdh.toFixed(2)),
      startTime: pdhTime,
      touchTimes: [pdhTime],
      touchCount: 1,
      swept: pdhSweep.swept,
      sweptTime: pdhSweep.sweptTime,
      sweepReclaimed: pdhSweep.sweepReclaimed,
    });

    const pdlSweep = evaluateSweep(candles, pdl, 'sell_side', splitIdx);
    pools.push({
      id: `liq-pdl-${splitIdx}`,
      kind: 'PDL',
      side: 'sell_side',
      price: Number(pdl.toFixed(2)),
      startTime: pdlTime,
      touchTimes: [pdlTime],
      touchCount: 1,
      swept: pdlSweep.swept,
      sweptTime: pdlSweep.sweptTime,
      sweepReclaimed: pdlSweep.sweepReclaimed,
    });
  }

  return pools;
}

/**
 * Runs complete Smart Money Concepts (SMC) analysis over an OHLCV series.
 */
export function analyzeSmc(
  candles: Candle[],
  config?: Partial<ScannerConfig>,
  timeframe: Timeframe = '5m',
): SmcAnalysis {
  const cfg: ScannerConfig = { ...DEFAULT_SCANNER_CONFIG, ...config };

  if (candles.length === 0) {
    const baseEmpty = {
      timeframe,
      trend: 'neutral' as TrendBias,
      atr: 0,
      rvol: 1,
      swings: [],
      structureBreaks: [],
      fvgs: [],
      orderBlocks: [],
      liquidityPools: [],
    };
    return {
      ...baseEmpty,
      ...generateTradeSignals([], baseEmpty),
    };
  }

  const atrSeries = computeAtr(candles, cfg.atrPeriod);
  const rvolSeries = computeRvol(candles, 20);
  const swings = detectSwings(candles, cfg.swingLookback);
  const { structureBreaks, trend } = detectStructureBreaks(
    candles,
    swings,
    cfg.swingLookback,
  );
  const fvgs = detectFairValueGaps(candles, atrSeries);
  const orderBlocks = detectOrderBlocks(
    candles,
    atrSeries,
    rvolSeries,
    fvgs,
    structureBreaks,
    cfg,
  );
  const liquidityPools = detectLiquidityPools(
    candles,
    swings,
    cfg.liquidityTolerancePct,
  );

  const baseAnalysis = {
    timeframe,
    trend,
    atr: Number((atrSeries[atrSeries.length - 1] ?? 0).toFixed(2)),
    rvol: Number((rvolSeries[rvolSeries.length - 1] ?? 1).toFixed(2)),
    swings,
    structureBreaks,
    fvgs,
    orderBlocks,
    liquidityPools,
  };

  const { tradeSignals, tradePlan } = generateTradeSignals(candles, baseAnalysis);

  return {
    ...baseAnalysis,
    tradeSignals,
    tradePlan,
  };
}

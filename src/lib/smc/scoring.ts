import { computeVolumeProfile, computeVwap } from './indicators';
import type {
  BoardRow,
  Candle,
  Direction,
  LiquidityPool,
  OrderBlock,
  SmcAnalysis,
  StockMeta,
  Timeframe,
} from './types';

function computeDistancePct(ltp: number, ob: OrderBlock): number {
  if (ltp <= 0) return 0;
  if (ltp >= ob.bottom && ltp <= ob.top) return 0;
  if (ltp > ob.top) {
    return ((ltp - ob.top) / ltp) * 100;
  }
  return ((ob.bottom - ltp) / ltp) * 100;
}

function selectPrimaryOb(
  orderBlocks: OrderBlock[],
  ltp: number,
): { ob: OrderBlock; distancePct: number } | null {
  const retesting = orderBlocks.filter((ob) => ob.status === 'retesting');
  if (retesting.length > 0) {
    retesting.sort((a, b) => b.strengthScore - a.strengthScore);
    const chosen = retesting[0];
    return {
      ob: chosen,
      distancePct: Number(computeDistancePct(ltp, chosen).toFixed(2)),
    };
  }

  const unmitigated = orderBlocks.filter((ob) => ob.status === 'unmitigated');
  if (unmitigated.length > 0) {
    unmitigated.sort(
      (a, b) => computeDistancePct(ltp, a) - computeDistancePct(ltp, b),
    );
    const chosen = unmitigated[0];
    return {
      ob: chosen,
      distancePct: Number(computeDistancePct(ltp, chosen).toFixed(2)),
    };
  }

  const fallback = orderBlocks.filter((ob) => ob.status === 'mitigated');
  if (fallback.length > 0) {
    fallback.sort(
      (a, b) => computeDistancePct(ltp, a) - computeDistancePct(ltp, b),
    );
    const chosen = fallback[0];
    return {
      ob: chosen,
      distancePct: Number(computeDistancePct(ltp, chosen).toFixed(2)),
    };
  }

  return null;
}

function selectNearestLiquidity(
  pools: LiquidityPool[],
  ltp: number,
): BoardRow['nearestLiquidity'] {
  if (pools.length === 0 || ltp <= 0) return null;

  // Prefer recently reclaimed sweeps, otherwise closest unswept pool.
  const reclaimed = pools.filter((p) => p.sweepReclaimed);
  const candidates = reclaimed.length > 0 ? reclaimed : pools;

  let best = candidates[0];
  let bestDist = (Math.abs(best.price - ltp) / ltp) * 100;

  for (let i = 1; i < candidates.length; i++) {
    const dist = (Math.abs(candidates[i].price - ltp) / ltp) * 100;
    if (dist < bestDist) {
      best = candidates[i];
      bestDist = dist;
    }
  }

  return {
    kind: best.kind,
    side: best.side,
    price: best.price,
    distancePct: Number(bestDist.toFixed(2)),
    swept: best.swept,
    sweepReclaimed: best.sweepReclaimed,
  };
}

/**
 * Computes the Intraday Strength Board row and composite rank score for a single symbol.
 */
export function buildBoardRow(
  meta: StockMeta,
  candles: Candle[],
  analysis: SmcAnalysis,
  timeframe: Timeframe,
  isCustomCsv = false,
): BoardRow {
  const n = candles.length;
  const last = candles[n - 1];
  const ltp = last ? Number(last.close.toFixed(2)) : meta.basePrice;
  const refIdx = Math.max(0, n - 25);
  const refOpen = candles[refIdx]?.open ?? ltp;
  const pointChange = Number((ltp - refOpen).toFixed(2));
  const changePct =
    refOpen > 0 ? Number((((ltp - refOpen) / refOpen) * 100).toFixed(2)) : 0;
  const vwap = candles.length > 0 ? computeVwap(candles, 80) : ltp;

  const primary = selectPrimaryOb(analysis.orderBlocks, ltp);
  const nearestLiq = selectNearestLiquidity(analysis.liquidityPools, ltp);
  const latestBreak =
    analysis.structureBreaks.length > 0
      ? analysis.structureBreaks[analysis.structureBreaks.length - 1]
      : null;

  const direction: Direction = primary
    ? primary.ob.direction
    : analysis.trend === 'bearish'
      ? 'bearish'
      : changePct < -0.25 && analysis.trend !== 'bullish'
        ? 'bearish'
        : 'bullish';

  // Composite Strength Score (0 - 100)
  let score = 0;
  if (primary) {
    score += 0.45 * primary.ob.strengthScore;

    if (primary.ob.status === 'retesting' || primary.distancePct < 0.25) {
      score += 30;
    } else if (primary.distancePct < 3.0) {
      score += 30 * (1 - (primary.distancePct - 0.25) / 2.75);
    }

    if (primary.ob.hasFvg) score += 7;
  } else {
    score += 18;
  }

  if (analysis.trend === direction) {
    score += 7;
  }

  const matchingSweep = analysis.liquidityPools.find(
    (p) =>
      p.sweepReclaimed &&
      ((direction === 'bullish' && p.side === 'sell_side') ||
        (direction === 'bearish' && p.side === 'buy_side')),
  );
  if (matchingSweep) {
    score += 14;
  }

  if (analysis.rvol >= 1.5) {
    score += Math.min(8, (analysis.rvol - 1.2) * 5);
  }

  const strengthScore = Math.max(0, Math.min(100, Math.round(score)));

  const signals: string[] = [];
  if (primary) {
    if (primary.ob.status === 'retesting') {
      signals.push('Retesting OB');
    } else if (primary.ob.status === 'unmitigated') {
      signals.push('Fresh OB');
    }
    if (primary.ob.hasFvg) signals.push('FVG');
  }
  if (latestBreak) {
    signals.push(latestBreak.kind);
  }
  if (matchingSweep) {
    signals.push(matchingSweep.side === 'sell_side' ? 'SSL Sweep' : 'BSL Sweep');
  } else if (nearestLiq?.swept) {
    signals.push(nearestLiq.side === 'sell_side' ? 'SSL Sweep' : 'BSL Sweep');
  }
  if (analysis.rvol >= 1.4) {
    signals.push(`RVOL ${analysis.rvol.toFixed(1)}x`);
  }

  const sparkStart = Math.max(0, n - 24);
  const sparkline = candles.slice(sparkStart).map((c) => c.close);

  const convictionDots = Math.max(1, Math.min(5, Math.ceil(strengthScore / 20)));

  const invalidationPrice = Number(
    (direction === 'bullish'
      ? primary
        ? primary.ob.bottom
        : ltp * 0.99
      : primary
        ? primary.ob.top
        : ltp * 1.01
    ).toFixed(2),
  );

  const targetCandidates = [
    ...analysis.liquidityPools.map((p) => p.price),
    ...analysis.swings.map((s) => s.price),
  ];

  let targetPrice: number;
  if (direction === 'bullish') {
    const above = targetCandidates
      .filter((p) => p > ltp * 1.004)
      .sort((a, b) => a - b);
    targetPrice = Number((above[0] ?? ltp * 1.022).toFixed(2));
  } else {
    const below = targetCandidates
      .filter((p) => p < ltp * 0.996)
      .sort((a, b) => b - a);
    targetPrice = Number((below[0] ?? ltp * 0.978).toFixed(2));
  }

  const risk = Math.max(ltp * 0.0025, Math.abs(ltp - invalidationPrice));
  const reward = Math.max(risk * 0.8, Math.abs(targetPrice - ltp));
  const riskReward = Number(
    Math.max(0.8, Math.min(8.0, reward / risk)).toFixed(1),
  );

  const recentCutoffTime = candles[Math.max(0, n - 30)]?.time ?? 0;
  const recentSweep = analysis.liquidityPools.some(
    (p) => p.sweepReclaimed && (p.sweptTime ?? 0) >= recentCutoffTime,
  );

  const { profile, pricePositionPct } = computeVolumeProfile(
    candles,
    analysis.orderBlocks,
    16,
  );

  return {
    symbol: meta.symbol,
    name: meta.name,
    sector: meta.sector,
    lotSize: meta.lotSize,
    timeframe,
    ltp,
    pointChange,
    changePct,
    vwap,
    rvol: analysis.rvol,
    trend: analysis.trend,
    direction,
    strengthScore,
    convictionDots,
    riskReward,
    targetPrice,
    invalidationPrice,
    recentSweep,
    profile,
    pricePositionPct,
    primaryOb: primary
      ? {
          id: primary.ob.id,
          direction: primary.ob.direction,
          top: primary.ob.top,
          bottom: primary.ob.bottom,
          mid: primary.ob.mid,
          status: primary.ob.status,
          distancePct: primary.distancePct,
          hasFvg: primary.ob.hasFvg,
          hasBos: primary.ob.hasBos,
          displacementAtr: primary.ob.displacementAtr,
          strengthScore: primary.ob.strengthScore,
        }
      : null,
    nearestLiquidity: nearestLiq,
    latestBreak: latestBreak
      ? {
          kind: latestBreak.kind,
          direction: latestBreak.direction,
          time: latestBreak.time,
        }
      : null,
    signals,
    sparkline,
    isCustomCsv,
  };
}

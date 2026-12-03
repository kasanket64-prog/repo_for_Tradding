import type { Candle, OrderBlock, ProfileBar, SwingPoint } from './types';

/**
 * Computes Wilder's RMA Average True Range (ATR) across the candle series.
 * Returns an array aligned index-for-index with `candles`.
 */
export function computeAtr(candles: Candle[], period = 14): number[] {
  const n = candles.length;
  if (n === 0) return [];

  const effectivePeriod = Math.max(1, Math.floor(period));
  const tr = new Array<number>(n);

  for (let i = 0; i < n; i++) {
    const c = candles[i];
    if (i === 0) {
      tr[i] = Math.max(0, c.high - c.low);
    } else {
      const prevClose = candles[i - 1].close;
      tr[i] = Math.max(
        c.high - c.low,
        Math.abs(c.high - prevClose),
        Math.abs(c.low - prevClose),
      );
    }
  }

  const atr = new Array<number>(n);
  let sum = 0;

  for (let i = 0; i < n; i++) {
    if (i < effectivePeriod) {
      sum += tr[i];
      atr[i] = sum / (i + 1);
    } else if (i === effectivePeriod) {
      sum += tr[i] - tr[0];
      const seed = (atr[i - 1] * (effectivePeriod - 1) + tr[i]) / effectivePeriod;
      atr[i] = seed;
    } else {
      atr[i] = (atr[i - 1] * (effectivePeriod - 1) + tr[i]) / effectivePeriod;
    }
  }

  return atr;
}

/**
 * Computes Relative Volume (RVOL) for each candle against a trailing SMA of volume.
 */
export function computeRvol(candles: Candle[], period = 20): number[] {
  const n = candles.length;
  if (n === 0) return [];

  const effectivePeriod = Math.max(1, Math.floor(period));
  const rvol = new Array<number>(n);
  let rollingSum = 0;

  for (let i = 0; i < n; i++) {
    const vol = Math.max(0, candles[i].volume);
    if (i === 0) {
      rvol[i] = 1;
      rollingSum += vol;
      continue;
    }

    const windowLen = Math.min(i, effectivePeriod);
    const avg = rollingSum / windowLen;
    rvol[i] = avg > 0 ? vol / avg : 1;

    rollingSum += vol;
    if (i >= effectivePeriod) {
      rollingSum -= Math.max(0, candles[i - effectivePeriod].volume);
    }
  }

  return rvol;
}

/**
 * Detects strict local pivot highs and pivot lows checking `lookback` bars on each side.
 */
export function detectSwings(candles: Candle[], lookback = 3): SwingPoint[] {
  const n = candles.length;
  const lb = Math.max(1, Math.floor(lookback));
  if (n < lb * 2 + 1) return [];

  const swings: SwingPoint[] = [];

  for (let i = lb; i < n - lb; i++) {
    const cur = candles[i];
    let isHigh = true;
    let isLow = true;

    for (let j = i - lb; j <= i + lb; j++) {
      if (j === i) continue;
      if (j < i ? candles[j].high > cur.high : candles[j].high >= cur.high) {
        isHigh = false;
      }
      if (j < i ? candles[j].low < cur.low : candles[j].low <= cur.low) {
        isLow = false;
      }
      if (!isHigh && !isLow) break;
    }

    if (isHigh) {
      swings.push({
        index: i,
        time: cur.time,
        price: cur.high,
        type: 'high',
      });
    }
    if (isLow) {
      swings.push({
        index: i,
        time: cur.time,
        price: cur.low,
        type: 'low',
      });
    }
  }

  return swings;
}

/**
 * Computes anchored session VWAP over the trailing lookback window (default 80 bars).
 */
export function computeVwap(candles: Candle[], windowBars = 80): number {
  if (candles.length === 0) return 0;
  const slice = candles.slice(Math.max(0, candles.length - windowBars));
  let pvSum = 0;
  let volSum = 0;

  for (const c of slice) {
    const typical = (c.high + c.low + c.close) / 3;
    const vol = Math.max(0, c.volume);
    pvSum += typical * vol;
    volSum += vol;
  }

  if (volSum <= 0) {
    return Number(slice[slice.length - 1].close.toFixed(2));
  }
  return Number((pvSum / volSum).toFixed(2));
}

/**
 * Computes a normalized horizontal volume & Order Block profile across `bins` price buckets.
 */
export function computeVolumeProfile(
  candles: Candle[],
  orderBlocks: OrderBlock[],
  bins = 16,
): { profile: ProfileBar[]; pricePositionPct: number } {
  const effectiveBins = Math.max(4, bins);
  if (candles.length === 0) {
    return {
      profile: Array.from({ length: effectiveBins }, () => ({
        normVol: 0.25,
        isOb: false,
      })),
      pricePositionPct: 50,
    };
  }

  const slice = candles.slice(Math.max(0, candles.length - 80));
  let minLow = Infinity;
  let maxHigh = -Infinity;
  for (const c of slice) {
    if (c.low < minLow) minLow = c.low;
    if (c.high > maxHigh) maxHigh = c.high;
  }

  const lastClose = slice[slice.length - 1].close;
  if (!Number.isFinite(minLow) || !Number.isFinite(maxHigh) || maxHigh <= minLow) {
    return {
      profile: Array.from({ length: effectiveBins }, () => ({
        normVol: 0.35,
        isOb: false,
      })),
      pricePositionPct: 50,
    };
  }

  const range = maxHigh - minLow;
  const step = range / effectiveBins;
  const bucketVols = new Array<number>(effectiveBins).fill(0);

  for (const c of slice) {
    const startBin = Math.max(
      0,
      Math.min(effectiveBins - 1, Math.floor((c.low - minLow) / step)),
    );
    const endBin = Math.max(
      0,
      Math.min(effectiveBins - 1, Math.floor((c.high - minLow) / step)),
    );
    const span = endBin - startBin + 1;
    const share = Math.max(1, c.volume) / span;
    for (let b = startBin; b <= endBin; b++) {
      bucketVols[b] += share;
    }
  }

  const maxBucket = Math.max(...bucketVols, 1);
  const activeObs = orderBlocks.filter(
    (ob) => ob.status === 'unmitigated' || ob.status === 'retesting',
  );

  const profile: ProfileBar[] = bucketVols.map((vol, b) => {
    const bLow = minLow + b * step;
    const bHigh = bLow + step;
    const isOb = activeObs.some(
      (ob) => Math.max(ob.bottom, bLow) <= Math.min(ob.top, bHigh),
    );
    const normVol = Number(Math.max(0.12, Math.min(1, vol / maxBucket)).toFixed(2));
    return { normVol, isOb };
  });

  const rawPos = ((lastClose - minLow) / range) * 100;
  const pricePositionPct = Math.max(6, Math.min(94, Math.round(rawPos)));

  return { profile, pricePositionPct };
}

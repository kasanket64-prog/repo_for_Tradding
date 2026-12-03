import { NSE_FNO_UNIVERSE } from '@/lib/market/universe';
import type { Candle, StockMeta, Timeframe } from '@/lib/smc/types';
import type { MarketDataAdapter } from './types';

const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1h': 3600,
};

const TIMEFRAME_VOL_SCALE: Record<Timeframe, number> = {
  '1m': 0.55,
  '5m': 1.0,
  '15m': 1.65,
  '1h': 2.75,
};

function hashSymbol(symbol: string): number {
  let h = 2166136261;
  for (let i = 0; i < symbol.length; i++) {
    h ^= symbol.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function roundTick(price: number, tick = 0.05): number {
  const rounded = Math.round(price / tick) * tick;
  return Number(Math.max(tick, rounded).toFixed(2));
}

function generateSeries(
  meta: StockMeta,
  timeframe: Timeframe,
  barCount: number,
  endTimeSec: number,
): Candle[] {
  const stepSec = TIMEFRAME_SECONDS[timeframe];
  const tfSalt = hashSymbol(`${meta.symbol}:${timeframe}`);
  const rng = mulberry32(tfSalt);

  const volUnit = meta.volatility * 0.24 * TIMEFRAME_VOL_SCALE[timeframe];
  const baseVol = Math.max(4000, Math.round((5000000 / Math.max(10, meta.basePrice)) * meta.lotSize * 0.12));

  // Decide overall setup character per symbol/timeframe so the 200-stock board displays diverse real setups.
  const regimeSeed = rng();
  const isBullBias = regimeSeed < 0.54;
  const setupStyle = rng(); // <0.35 fresh retest, <0.72 displacement breakout, else liquidity sweep + OB

  const candles: Candle[] = [];
  let price = meta.basePrice * (0.985 + rng() * 0.03);
  const startTime = endTimeSec - (barCount - 1) * stepSec;

  // Build 180 bars with realistic phases:
  // 0..75: early trend + PDH/PDL reference
  // 76..115: consolidation creating Equal Highs / Equal Lows liquidity
  // 116..132: stop-hunt sweep + opposing OB candle + high-RVOL displacement + FVG
  // 133..164: secondary structure / impulse
  // 165..179: controlled retracement (some stocks retest the OB cleanly)
  const eqBandPrice = price;
  let obAnchorPrice = price;

  for (let i = 0; i < barCount; i++) {
    const time = startTime + i * stepSec;
    const open = price;
    let close = open;
    let high = open;
    let low = open;
    let volume = baseVol * (0.65 + rng() * 0.7);

    const stepSize = Math.max(meta.tickSize * 2, open * volUnit);

    if (i >= 76 && i <= 115) {
      // Consolidation band to form authentic EQH/EQL pivots
      const targetBand = eqBandPrice * (1 + (rng() - 0.5) * 0.008);
      const pull = (targetBand - open) * 0.45 + (rng() - 0.5) * stepSize * 0.85;
      close = open + pull;
      const bodyHi = Math.max(open, close);
      const bodyLo = Math.min(open, close);
      high = bodyHi + stepSize * (0.25 + rng() * 0.45);
      low = bodyLo - stepSize * (0.25 + rng() * 0.45);
      volume *= 0.8;
    } else if (i >= 116 && i <= 122) {
      // Stop-hunt sweep in opposite direction + opposing OB candle right at bar 122
      if (i === 120) {
        const sweepDir = isBullBias ? -1 : 1;
        close = open + sweepDir * stepSize * 0.35;
        high = isBullBias ? Math.max(open, close) + stepSize * 0.3 : Math.max(open, close) + stepSize * 2.1;
        low = isBullBias ? Math.min(open, close) - stepSize * 2.1 : Math.min(open, close) - stepSize * 0.3;
        volume *= 1.65;
      } else if (i === 122) {
        // Explicit last opposing candle before institutional displacement
        const oppDir = isBullBias ? -1 : 1;
        close = open + oppDir * stepSize * (0.95 + rng() * 0.4);
        high = Math.max(open, close) + stepSize * 0.28;
        low = Math.min(open, close) - stepSize * 0.28;
        obAnchorPrice = (open + close) / 2;
        volume *= 1.35;
      } else {
        const drift = (rng() - 0.5) * stepSize * 0.9;
        close = open + drift;
        high = Math.max(open, close) + stepSize * 0.35;
        low = Math.min(open, close) - stepSize * 0.35;
      }
    } else if (i >= 123 && i <= 126) {
      // Institutional displacement bars leaving OB + FVG + BOS
      const dir = isBullBias ? 1 : -1;
      const mult = i === 123 ? 2.6 + rng() * 1.1 : 1.7 + rng() * 0.8;
      close = open + dir * stepSize * mult;
      high = isBullBias
        ? close + stepSize * 0.22
        : open + stepSize * 0.14;
      low = isBullBias
        ? open - stepSize * 0.14
        : close - stepSize * 0.22;
      volume *= 2.3 + rng() * 1.2;
    } else if (i >= 158 && i <= 160 && setupStyle > 0.35) {
      // Secondary fresher OB nearer current price
      if (i === 158) {
        const oppDir = isBullBias ? -1 : 1;
        close = open + oppDir * stepSize * 0.9;
        high = Math.max(open, close) + stepSize * 0.25;
        low = Math.min(open, close) - stepSize * 0.25;
        obAnchorPrice = (open + close) / 2;
        volume *= 1.3;
      } else {
        const dir = isBullBias ? 1 : -1;
        close = open + dir * stepSize * (2.2 + rng() * 0.9);
        high = Math.max(open, close) + stepSize * 0.2;
        low = Math.min(open, close) - stepSize * 0.2;
        volume *= 2.1 + rng() * 0.9;
      }
    } else if (i >= barCount - 12 && setupStyle < 0.42) {
      // Gradual retracement toward the OB zone so active retests appear on the board
      const target = obAnchorPrice * (isBullBias ? 1.0012 : 0.9988);
      const stepToZone = (target - open) / Math.max(2, barCount - i);
      const noise = (rng() - 0.5) * stepSize * 0.45;
      close = open + stepToZone + noise;
      high = Math.max(open, close) + stepSize * 0.32;
      low = Math.min(open, close) - stepSize * 0.32;
      volume *= 0.95 + rng() * 0.5;
    } else {
      // Standard market noise + mild structural drift
      const trendBias = isBullBias ? 0.12 : -0.12;
      const move = (rng() - 0.5 + trendBias) * stepSize * 1.45;
      close = open + move;
      high = Math.max(open, close) + stepSize * (0.2 + rng() * 0.6);
      low = Math.min(open, close) - stepSize * (0.2 + rng() * 0.6);
    }

    const rOpen = roundTick(open, meta.tickSize);
    const rClose = roundTick(close, meta.tickSize);
    const rHigh = roundTick(Math.max(high, rOpen, rClose), meta.tickSize);
    const rLow = roundTick(Math.min(low, rOpen, rClose), meta.tickSize);

    candles.push({
      time,
      open: rOpen,
      high: rHigh,
      low: rLow,
      close: rClose,
      volume: Math.max(100, Math.round(volume)),
    });

    price = rClose;
  }

  return candles;
}

/**
 * Deterministic institutional price-action simulator covering all 200 NSE F&O stocks.
 */
export class SimulatedNseFnoAdapter implements MarketDataAdapter {
  readonly id = 'nse-fno-simulator';
  readonly name = 'NSE F&O Simulated Feed';
  readonly mode = 'simulated' as const;

  private readonly universe: StockMeta[] = NSE_FNO_UNIVERSE;
  private readonly universeMap = new Map<string, StockMeta>();
  private readonly series = new Map<string, Map<Timeframe, Candle[]>>();
  private lastBarTime: number;
  private tickRng = mulberry32(20261203);

  constructor(barCount = 180) {
    // Align baseline timestamp to the latest completed minute.
    this.lastBarTime = Math.floor(Date.now() / 60000) * 60;

    for (const meta of this.universe) {
      this.universeMap.set(meta.symbol, meta);
      const tfMap = new Map<Timeframe, Candle[]>();
      const timeframes: Timeframe[] = ['1m', '5m', '15m', '1h'];
      for (const tf of timeframes) {
        tfMap.set(tf, generateSeries(meta, tf, barCount, this.lastBarTime));
      }
      this.series.set(meta.symbol, tfMap);
    }
  }

  getUniverse(): StockMeta[] {
    return this.universe;
  }

  getMeta(symbol: string): StockMeta | undefined {
    return this.universeMap.get(symbol.toUpperCase());
  }

  getCandles(symbol: string, timeframe: Timeframe, limit = 180): Candle[] {
    const tfMap = this.series.get(symbol.toUpperCase());
    if (!tfMap) return [];
    const arr = tfMap.get(timeframe) ?? [];
    if (limit >= arr.length) return arr.slice();
    return arr.slice(arr.length - limit);
  }

  getStatus() {
    return {
      connected: true,
      lastBarTime: this.lastBarTime,
      message: `Streaming ${this.universe.length} simulated NSE F&O contracts`,
    };
  }

  /**
   * Micro-updates the forming candle on every ticker for live tick movement.
   */
  stepTick(): void {
    const timeframes: Timeframe[] = ['1m', '5m', '15m', '1h'];
    for (const meta of this.universe) {
      const tfMap = this.series.get(meta.symbol);
      if (!tfMap) continue;
      for (const tf of timeframes) {
        const arr = tfMap.get(tf);
        if (!arr || arr.length === 0) continue;
        const last = arr[arr.length - 1];
        const delta =
          last.close *
          meta.volatility *
          0.08 *
          TIMEFRAME_VOL_SCALE[tf] *
          (this.tickRng() - 0.495);
        const nextClose = roundTick(last.close + delta, meta.tickSize);
        last.close = nextClose;
        last.high = roundTick(Math.max(last.high, nextClose), meta.tickSize);
        last.low = roundTick(Math.min(last.low, nextClose), meta.tickSize);
        last.volume += Math.max(50, Math.round(last.volume * 0.03 * this.tickRng()));
      }
    }
  }

  /**
   * Closes the current forming bar and appends a fresh candle across all timeframes.
   */
  stepBar(): void {
    const timeframes: Timeframe[] = ['1m', '5m', '15m', '1h'];
    for (const meta of this.universe) {
      const tfMap = this.series.get(meta.symbol);
      if (!tfMap) continue;
      for (const tf of timeframes) {
        const arr = tfMap.get(tf);
        if (!arr || arr.length === 0) continue;
        const prev = arr[arr.length - 1];
        const stepSec = TIMEFRAME_SECONDS[tf];
        const stepSize = Math.max(meta.tickSize * 2, prev.close * meta.volatility * 0.24 * TIMEFRAME_VOL_SCALE[tf]);
        const impulseChance = this.tickRng();
        const mult = impulseChance > 0.88 ? 2.1 : 1.0;
        const dir = this.tickRng() > 0.49 ? 1 : -1;
        const nextOpen = prev.close;
        const nextClose = roundTick(nextOpen + dir * stepSize * mult * (0.4 + this.tickRng() * 0.8), meta.tickSize);
        const nextHigh = roundTick(Math.max(nextOpen, nextClose) + stepSize * (0.2 + this.tickRng() * 0.5), meta.tickSize);
        const nextLow = roundTick(Math.min(nextOpen, nextClose) - stepSize * (0.2 + this.tickRng() * 0.5), meta.tickSize);
        const nextVol = Math.max(200, Math.round(prev.volume * (0.7 + this.tickRng() * 0.8) * (mult > 1.5 ? 1.7 : 1)));

        arr.push({
          time: prev.time + stepSec,
          open: nextOpen,
          high: nextHigh,
          low: nextLow,
          close: nextClose,
          volume: nextVol,
        });
        if (arr.length > 180) {
          arr.shift();
        }
      }
    }
    this.lastBarTime += 60;
  }
}

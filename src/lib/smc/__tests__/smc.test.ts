import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SAMPLE_NSE_CSV } from '@/lib/adapters/csv';
import { SimulatedNseFnoAdapter } from '@/lib/adapters/simulator';
import { OrderBlockScannerEngine } from '@/lib/engine/scanner';
import { NSE_FNO_UNIVERSE } from '@/lib/market/universe';
import { analyzeSmc } from '../detector';
import {
  computeAtr,
  computeRvol,
  computeVolumeProfile,
  computeVwap,
  detectSwings,
} from '../indicators';
import { buildBoardRow } from '../scoring';
import type { Candle } from '../types';

function makeCandles(
  specs: Array<[open: number, high: number, low: number, close: number, volume?: number]>,
  startTime = 1796269500,
): Candle[] {
  return specs.map(([open, high, low, close, volume = 10000], idx) => ({
    time: startTime + idx * 300,
    open,
    high,
    low,
    close,
    volume,
  }));
}

describe('SMC indicators', () => {
  it('computes ATR and RVOL accurately on deterministic candles', () => {
    const candles = makeCandles([
      [100, 102, 98, 101, 1000],
      [101, 104, 100, 103, 1000],
      [103, 106, 102, 105, 1000],
      [105, 111, 104, 110, 3000],
    ]);

    const atr = computeAtr(candles, 3);
    assert.equal(atr.length, 4);
    assert.ok(Math.abs(atr[0] - 4) < 1e-4);
    assert.ok(Math.abs(atr[2] - 4) < 1e-4);
    assert.ok(atr[3] > 4.5);

    const rvol = computeRvol(candles, 3);
    assert.equal(rvol.length, 4);
    assert.ok(Math.abs(rvol[3] - 3.0) < 0.01);
  });

  it('detects strict swing highs and swing lows', () => {
    const specs: Array<[number, number, number, number]> = [
      [100, 101, 99, 100],
      [100, 102, 99.5, 101],
      [101, 105, 100.5, 104], // swing high at idx 2
      [104, 104, 100, 101],
      [101, 102, 99, 100],
      [100, 101, 95, 96], // swing low at idx 5
      [96, 100, 96, 99],
      [99, 102, 98, 101],
    ];
    const swings = detectSwings(makeCandles(specs), 2);
    assert.equal(
      swings.some((s) => s.type === 'high' && s.index === 2 && s.price === 105),
      true,
    );
    assert.equal(
      swings.some((s) => s.type === 'low' && s.index === 5 && s.price === 95),
      true,
    );
  });

  it('computes VWAP and 16-bar Volume/OB profile accurately', () => {
    const candles = makeCandles([
      [100, 102, 98, 100, 1000],
      [100, 104, 99, 103, 2000],
      [103, 108, 102, 107, 4000],
    ]);
    const vwap = computeVwap(candles, 10);
    assert.ok(vwap > 101 && vwap < 107);

    const { profile, pricePositionPct } = computeVolumeProfile(
      candles,
      [
        {
          id: 'ob-test',
          direction: 'bullish',
          createdIndex: 0,
          createdTime: candles[0].time,
          bottom: 98.5,
          top: 101.5,
          mid: 100,
          displacementAtr: 2.0,
          hasFvg: true,
          hasBos: true,
          rvol: 1.5,
          status: 'unmitigated',
          touches: 0,
          strengthScore: 85,
        },
      ],
      16,
    );
    assert.equal(profile.length, 16);
    assert.ok(profile.some((b) => b.isOb));
    assert.ok(profile.every((b) => b.normVol >= 0.12 && b.normVol <= 1));
    assert.ok(pricePositionPct >= 6 && pricePositionPct <= 94);
  });
});

describe('SMC Order Block & Market Structure detector', () => {
  function buildBullishObSequence(tailBars: Array<[number, number, number, number]>): Candle[] {
    const base: Array<[number, number, number, number, number]> = [];
    // 16 quiet range bars around 100 so ATR ~ 2.0
    for (let i = 0; i < 16; i++) {
      const mid = 100 + (i % 2 === 0 ? 0.4 : -0.4);
      base.push([mid, mid + 1.0, mid - 1.0, mid + (i % 2 === 0 ? 0.3 : -0.3), 10000]);
    }
    // Index 16: last opposing bearish candle -> Bullish OB [98.5 .. 101.0]
    base.push([100.5, 101.0, 98.5, 98.8, 14000]);
    // Index 17: strong bullish displacement leaving FVG (101.0 .. 103.8)
    base.push([99.0, 107.0, 98.9, 106.5, 32000]);
    // Index 18-19: follow-through holding above FVG
    base.push([106.5, 109.0, 103.8, 108.5, 22000]);
    base.push([108.5, 110.0, 107.5, 109.2, 16000]);

    for (const [o, h, l, c] of tailBars) {
      base.push([o, h, l, c, 12000]);
    }
    return makeCandles(base);
  }

  it('detects bullish Order Block + FVG + BOS and transitions unmitigated -> retesting -> mitigated -> invalidated', () => {
    // 1) Unmitigated
    const unmitigated = analyzeSmc(buildBullishObSequence([]), { swingLookback: 2 });
    const ob1 = unmitigated.orderBlocks.find((o) => o.direction === 'bullish');
    assert.ok(ob1);
    assert.equal(ob1.status, 'unmitigated');
    assert.equal(ob1.hasFvg, true);
    assert.equal(ob1.hasBos, true);
    assert.equal(ob1.bottom, 98.5);
    assert.equal(ob1.top, 101.0);

    // 2) Retesting (last bar dips into [98.5, 101.0] and holds above 98.5)
    const retesting = analyzeSmc(
      buildBullishObSequence([
        [108.5, 108.8, 104.0, 104.5],
        [104.5, 105.0, 100.2, 101.8],
      ]),
      { swingLookback: 2 },
    );
    const ob2 = retesting.orderBlocks.find((o) => o.createdIndex === 16);
    assert.equal(ob2?.status, 'retesting');

    // 3) Mitigated (dipped below 50% midpoint 99.75 earlier, now bounced away)
    const mitigated = analyzeSmc(
      buildBullishObSequence([
        [108.0, 108.2, 99.2, 102.0],
        [102.0, 106.0, 101.8, 105.5],
        [105.5, 107.5, 105.0, 107.0],
        [107.0, 108.5, 106.5, 108.2],
      ]),
      { swingLookback: 2 },
    );
    const ob3 = mitigated.orderBlocks.find((o) => o.createdIndex === 16);
    assert.equal(ob3?.status, 'mitigated');

    // 4) Invalidated (candle closes decisively below OB bottom 98.5)
    const invalidated = analyzeSmc(
      buildBullishObSequence([[105.0, 105.2, 96.0, 96.8]]),
      { swingLookback: 2 },
    );
    const ob4 = invalidated.orderBlocks.find((o) => o.createdIndex === 16);
    assert.equal(ob4?.status, 'invalidated');
  });

  it('detects bearish Order Block on impulsive selloff', () => {
    const specs: Array<[number, number, number, number, number]> = [];
    for (let i = 0; i < 16; i++) {
      specs.push([200, 201, 199, 200.2, 10000]);
    }
    // Last bullish candle before drop -> Bearish OB
    specs.push([199.5, 202.0, 199.2, 201.6, 15000]);
    // Strong bearish displacement
    specs.push([201.5, 201.7, 193.0, 193.5, 34000]);
    specs.push([193.5, 196.0, 191.5, 192.0, 20000]);

    const analysis = analyzeSmc(makeCandles(specs), { swingLookback: 2 });
    const bearOb = analysis.orderBlocks.find((o) => o.direction === 'bearish');
    assert.ok(bearOb);
    assert.equal(bearOb.createdIndex, 16);
    assert.equal(bearOb.status, 'unmitigated');
  });

  it('detects bearish trend flipping into bullish CHoCH without lookahead', () => {
    const specs: Array<[number, number, number, number]> = [
      [120, 121, 119, 120],
      [120, 121, 118, 119],
      [119, 120, 114, 115], // idx 2 swing low = 114
      [115, 117, 114.5, 116],
      [116, 118, 115.5, 117],
      [117, 118, 112, 112.5], // breaks 114 -> bearish BOS
      [112.5, 113.5, 111, 112],
      [112, 115, 111.5, 114.5],
      [114.5, 116, 114, 115], // idx 8 swing high = 116
      [115, 115.5, 113, 113.5],
      [113.5, 114, 112, 113],
      [113, 114.5, 112.5, 114],
      [114, 120, 113.8, 119.5], // breaks confirmed swing high 116 -> bullish CHoCH!
    ];

    const analysis = analyzeSmc(makeCandles(specs), { swingLookback: 2 });
    assert.equal(
      analysis.structureBreaks.some((b) => b.kind === 'BOS' && b.direction === 'bearish'),
      true,
    );
    assert.equal(
      analysis.structureBreaks.some((b) => b.kind === 'CHoCH' && b.direction === 'bullish'),
      true,
    );
    assert.equal(analysis.trend, 'bullish');
  });

  it('clusters Equal Highs (EQH) and detects sweep + reclaim', () => {
    const specs: Array<[number, number, number, number]> = [
      [100, 101, 99, 100],
      [100, 102, 99.5, 101],
      [101, 105.0, 100.5, 103], // swing high #1 = 105.0
      [103, 103.5, 100, 101],
      [101, 102, 99.5, 100.5],
      [100.5, 103, 100, 102],
      [102, 105.1, 101, 103.5], // swing high #2 = 105.1 (within 0.18%)
      [103.5, 104, 101, 102],
      [102, 103, 100.5, 101.5],
      [101.5, 103, 101, 102.5],
      [102.5, 106.4, 102, 103.2], // sweeps > 105.05 and closes back below!
      [103.2, 103.5, 101, 101.5],
    ];

    const analysis = analyzeSmc(makeCandles(specs), {
      swingLookback: 2,
      liquidityTolerancePct: 0.2,
    });
    const eqh = analysis.liquidityPools.find((p) => p.kind === 'EQH');
    assert.ok(eqh);
    assert.equal(eqh.touchCount, 2);
    assert.equal(eqh.swept, true);
    assert.equal(eqh.sweepReclaimed, true);
  });

  it('generates BUY, SELL, and HOLD trade plans plus sorted cooldown-spaced markers', () => {
    // 1) Bullish OB retest setup -> BUY
    const bullSpecs: Array<[number, number, number, number, number]> = [];
    for (let i = 0; i < 16; i++) {
      const mid = 100 + (i % 2 === 0 ? 0.4 : -0.4);
      bullSpecs.push([mid, mid + 1.0, mid - 1.0, mid + (i % 2 === 0 ? 0.3 : -0.3), 10000]);
    }
    bullSpecs.push([100.5, 101.0, 98.5, 98.8, 14000]); // idx 16 Bullish OB [98.5, 101.0]
    bullSpecs.push([99.0, 107.0, 98.9, 106.5, 32000]); // displacement + BOS
    bullSpecs.push([106.5, 108.0, 105.0, 107.2, 20000]);
    bullSpecs.push([107.2, 107.5, 102.0, 102.5, 15000]);
    bullSpecs.push([102.5, 103.5, 100.1, 103.0, 22000]); // retest bounce off OB

    const bullAnalysis = analyzeSmc(makeCandles(bullSpecs), { swingLookback: 2 });
    assert.equal(bullAnalysis.tradePlan.action, 'BUY');
    assert.ok(bullAnalysis.tradePlan.stopLoss < bullAnalysis.tradePlan.entryZone.low);
    assert.ok(bullAnalysis.tradePlan.tp1 < bullAnalysis.tradePlan.tp2);
    assert.ok(bullAnalysis.tradeSignals.some((s) => s.action === 'BUY'));

    // 2) Bearish OB retest setup -> SELL
    const bearSpecs: Array<[number, number, number, number, number]> = [];
    for (let i = 0; i < 16; i++) {
      const mid = 200 + (i % 2 === 0 ? 0.4 : -0.4);
      bearSpecs.push([mid, mid + 1.0, mid - 1.0, mid + (i % 2 === 0 ? 0.3 : -0.3), 10000]);
    }
    bearSpecs.push([199.5, 202.0, 199.2, 201.6, 15000]); // idx 16 Bearish OB [199.2, 202.0]
    bearSpecs.push([201.5, 201.7, 193.0, 193.5, 34000]); // displacement + BOS
    bearSpecs.push([193.5, 195.0, 192.0, 192.8, 20000]);
    bearSpecs.push([192.8, 197.5, 192.5, 197.0, 15000]);
    bearSpecs.push([197.0, 199.8, 196.2, 196.5, 22000]); // retest rejection off Bearish OB

    const bearAnalysis = analyzeSmc(makeCandles(bearSpecs), { swingLookback: 2 });
    assert.equal(bearAnalysis.tradePlan.action, 'SELL');
    assert.ok(bearAnalysis.tradePlan.stopLoss > bearAnalysis.tradePlan.entryZone.high);
    assert.ok(bearAnalysis.tradePlan.tp1 > bearAnalysis.tradePlan.tp2);
    assert.ok(bearAnalysis.tradeSignals.some((s) => s.action === 'SELL'));

    // 3) Flat/choppy price action -> HOLD + ascending signals with cooldown >= 6
    const chopSpecs: Array<[number, number, number, number, number]> = [];
    for (let i = 0; i < 30; i++) {
      const o = 100 + (i % 2 === 0 ? -0.3 : 0.3);
      const c = 100 + (i % 2 === 0 ? 0.3 : -0.3);
      chopSpecs.push([o, 101.0, 99.0, c, 10000]);
    }
    const chopAnalysis = analyzeSmc(makeCandles(chopSpecs), { swingLookback: 2 });
    assert.equal(chopAnalysis.tradePlan.action, 'HOLD');
    assert.ok(chopAnalysis.tradeSignals.some((s) => s.action === 'HOLD'));

    for (let i = 1; i < bullAnalysis.tradeSignals.length; i++) {
      assert.ok(bullAnalysis.tradeSignals[i].time > bullAnalysis.tradeSignals[i - 1].time);
      assert.ok(bullAnalysis.tradeSignals[i].index - bullAnalysis.tradeSignals[i - 1].index >= 6);
    }
  });
});

describe('NSE F&O Universe, Scanner Engine & Full 200-Stock Performance', () => {
  it('contains 200 unique valid NSE F&O stocks', () => {
    assert.equal(NSE_FNO_UNIVERSE.length, 200);
    const unique = new Set(NSE_FNO_UNIVERSE.map((s) => s.symbol));
    assert.equal(unique.size, 200);
    for (const stock of NSE_FNO_UNIVERSE) {
      assert.ok(stock.basePrice > 0);
      assert.ok(stock.lotSize > 0);
      assert.ok(stock.sector.length > 0);
    }
  });

  it('scans and ranks all 200 simulated NSE F&O stocks in under 500ms', () => {
    const adapter = new SimulatedNseFnoAdapter(180);
    const universe = adapter.getUniverse();
    const t0 = performance.now();

    const rows = universe.map((meta) => {
      const candles = adapter.getCandles(meta.symbol, '5m', 180);
      const analysis = analyzeSmc(candles, undefined, '5m');
      return buildBoardRow(meta, candles, analysis, '5m');
    });

    const elapsed = performance.now() - t0;
    assert.equal(rows.length, 200);
    assert.ok(elapsed < 500, `Expected < 500ms, took ${elapsed.toFixed(1)}ms`);
    assert.equal(rows.some((r) => r.primaryOb !== null), true);
    assert.equal(rows.some((r) => r.nearestLiquidity !== null), true);
  });

  it('supports board, symbol MTF detail, CSV import, and stepAndScan on OrderBlockScannerEngine', () => {
    const engine = new OrderBlockScannerEngine();
    try {
      const board = engine.getBoard({ timeframe: '5m' });
      assert.equal(board.rows.length, 200);
      assert.equal(board.stats.totalStocks, 200);
      assert.ok(board.sectors.length >= 10);

      const topRow = board.rows[0];
      assert.ok(topRow.vwap > 0);
      assert.ok(topRow.convictionDots >= 1 && topRow.convictionDots <= 5);
      assert.ok(topRow.riskReward >= 0.8);
      assert.equal(topRow.profile.length, 16);
      assert.equal(typeof topRow.recentSweep, 'boolean');
      assert.equal(typeof board.sectors[0].avgChangePct, 'number');

      const detail = engine.getSymbolDetail('RELIANCE', '5m');
      assert.ok(detail);
      assert.equal(detail.candles.length, 180);
      assert.equal(detail.mtfSummary.length, 4);

      const beforeCount = board.scanMeta.scanCount;
      const stepped = engine.stepAndScan('bar');
      assert.ok(stepped.scanMeta.scanCount > beforeCount);

      const imported = engine.importCsv({
        symbol: 'CUSTOM_TEST',
        sector: 'Custom CSV',
        timeframe: '5m',
        csvText: SAMPLE_NSE_CSV,
      });
      assert.equal(imported.symbol, 'CUSTOM_TEST');
      assert.equal(imported.candleCount, 90);
      assert.equal(imported.row.isCustomCsv, true);
    } finally {
      engine.dispose();
    }
  });
});

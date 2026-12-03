import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SimulatedNseFnoAdapter } from '@/lib/adapters/simulator';
import { getLiveFeedReadiness } from '@/lib/adapters/live-registry';
import { runOrderBlockBacktest } from '@/lib/backtest/engine';
import { formatTechnicalState } from '@/lib/compliance/sebi';
import { getNseSessionStatus } from '@/lib/market/nse-hours';

describe('Zero-Lookahead Backtester, NSE Hours & SEBI Compliance Framing', () => {
  it('enforces zero lookahead: future bar mutations do not alter prior trade entries', () => {
    const adapter = new SimulatedNseFnoAdapter(180);
    const candles = adapter.getCandles('RELIANCE', '5m', 180);

    const baseline = runOrderBlockBacktest(
      candles,
      { symbol: 'RELIANCE', timeframe: '5m', dataSource: 'SIMULATION' },
      { warmupBars: 30, minConfidence: 50, slippageBps: 5 },
    );

    const cutoff = 120;
    const mutatedFuture = candles.map((c, idx) =>
      idx > cutoff
        ? {
            ...c,
            open: Number((c.open * 1.4).toFixed(2)),
            high: Number((c.high * 1.45).toFixed(2)),
            low: Number((c.low * 1.35).toFixed(2)),
            close: Number((c.close * 1.42).toFixed(2)),
          }
        : c,
    );

    const altered = runOrderBlockBacktest(
      mutatedFuture,
      { symbol: 'RELIANCE', timeframe: '5m', dataSource: 'SIMULATION' },
      { warmupBars: 30, minConfidence: 50, slippageBps: 5 },
    );

    assert.equal(baseline.zeroLookaheadVerified, true);
    const baseBefore = baseline.trades.filter((t) => t.signalBarIndex <= cutoff - 1);
    const alteredBefore = altered.trades.filter((t) => t.signalBarIndex <= cutoff - 1);

    assert.equal(baseBefore.length, alteredBefore.length);
    for (let i = 0; i < baseBefore.length; i++) {
      assert.equal(baseBefore[i].signalBarIndex, alteredBefore[i].signalBarIndex);
      assert.equal(baseBefore[i].entryBarIndex, alteredBefore[i].entryBarIndex);
      assert.equal(baseBefore[i].entryPrice, alteredBefore[i].entryPrice);
      assert.equal(baseBefore[i].direction, alteredBefore[i].direction);
    }

    assert.ok(baseline.metrics.finalEquity > 0);
  });

  it('tracks slippage cost and equity curve consistency across trades', () => {
    const adapter = new SimulatedNseFnoAdapter(180);
    const candles = adapter.getCandles('RECLTD', '5m', 180);

    const zeroSlip = runOrderBlockBacktest(
      candles,
      { symbol: 'RECLTD', timeframe: '5m', dataSource: 'SIMULATION' },
      { slippageBps: 0, minConfidence: 50 },
    );
    const withSlip = runOrderBlockBacktest(
      candles,
      { symbol: 'RECLTD', timeframe: '5m', dataSource: 'SIMULATION' },
      { slippageBps: 15, minConfidence: 50 },
    );

    assert.equal(zeroSlip.equityCurve.length, zeroSlip.trades.length + 1);
    if (withSlip.trades.length > 0) {
      assert.ok(withSlip.metrics.totalSlippageCostPct > 0);
      assert.ok(withSlip.metrics.finalEquity <= zeroSlip.metrics.finalEquity + 1);
    }
  });

  it('computes NSE IST trading sessions, live feed readiness, and SEBI technical labels', () => {
    // 2026-12-04 Friday 10:30 IST = 05:00 UTC -> NSE OPEN
    const marketOpen = getNseSessionStatus(Date.UTC(2026, 11, 4, 5, 0, 0));
    assert.equal(marketOpen.session, 'OPEN');
    assert.equal(marketOpen.isLiveTradingHours, true);

    // 2026-12-04 Friday 09:05 IST = 03:35 UTC -> PRE_OPEN
    const preOpen = getNseSessionStatus(Date.UTC(2026, 11, 4, 3, 35, 0));
    assert.equal(preOpen.session, 'PRE_OPEN');

    // 2026-12-05 Saturday 11:00 IST -> WEEKEND CLOSED
    const weekend = getNseSessionStatus(Date.UTC(2026, 11, 5, 5, 30, 0));
    assert.equal(weekend.session, 'CLOSED');
    assert.equal(weekend.label, 'WEEKEND CLOSED');

    // 2026-12-25 Christmas holiday -> NSE HOLIDAY
    const holiday = getNseSessionStatus(Date.UTC(2026, 11, 25, 5, 0, 0));
    assert.equal(holiday.session, 'CLOSED');
    assert.equal(holiday.label, 'NSE HOLIDAY');

    // SEBI technical labels
    assert.equal(formatTechnicalState('BUY').badge, 'BULLISH OB SETUP');
    assert.equal(formatTechnicalState('SELL').badge, 'BEARISH OB SETUP');
    assert.equal(formatTechnicalState('HOLD').badge, 'NEUTRAL / WAIT');

    // Live feed readiness detection
    const simReady = getLiveFeedReadiness({});
    assert.equal(simReady.activeFeedMode, 'simulated');
    assert.equal(simReady.configuredProviders, 0);

    const liveReady = getLiveFeedReadiness({
      ORDERBLOCK_FEED_MODE: 'live',
      DHAN_CLIENT_ID: '100001',
      DHAN_ACCESS_TOKEN: 'secret-token',
    });
    assert.equal(liveReady.activeFeedMode, 'broker');
    assert.equal(liveReady.configuredProviders, 1);
  });
});

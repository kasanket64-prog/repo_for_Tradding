import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  parseYahooChartResponse,
  toYahooNseSymbol,
} from '@/lib/adapters/yahoo-nse';
import { OrderBlockScannerEngine } from '@/lib/engine/scanner';

describe('Live NSE Yahoo Market Data Adapter', () => {
  it('maps NSE F&O symbols and special tickers to encoded Yahoo .NS symbols', () => {
    assert.equal(toYahooNseSymbol('RECLTD'), 'RECLTD.NS');
    assert.equal(toYahooNseSymbol('BAJAJ-AUTO'), 'BAJAJ-AUTO.NS');
    assert.equal(toYahooNseSymbol('M&M'), 'M%26M.NS');
    assert.equal(toYahooNseSymbol('M&MFIN'), 'M%26MFIN.NS');
    assert.equal(toYahooNseSymbol('ZOMATO'), 'ETERNAL.NS');
    assert.equal(toYahooNseSymbol('MCDOWELL-N'), 'UNITDSPR.NS');
    assert.equal(toYahooNseSymbol('L&TFH'), 'LTF.NS');
  });

  it('parses Yahoo Finance chart payloads, filters invalid bars, and merges live price', () => {
    assert.equal(parseYahooChartResponse(null), null);
    assert.equal(parseYahooChartResponse({ chart: { result: [] } }), null);

    const payload = {
      chart: {
        result: [
          {
            meta: {
              regularMarketPrice: 2945.6,
              chartPreviousClose: 2910.0,
              regularMarketTime: 1796370600,
            },
            timestamp: [1796370000, 1796370300, 1796370300, 1796370600],
            indicators: {
              quote: [
                {
                  open: [2910, null, 2925, 2930],
                  high: [2922, 2930, 2928, 2940],
                  low: [2908, 2915, 2920, 2927],
                  close: [2920, 2925, 2926, 2938],
                  volume: [12000, 0, 500, 18500],
                },
              ],
            },
          },
        ],
      },
    };

    const parsed = parseYahooChartResponse(payload, 180);
    assert.ok(parsed);
    // Bar 1 (null open) skipped; Bar 2 skipped because duplicate timestamp after Bar 0/1? Wait: bar 2 time is 1796370300 (> 1796370000), bar 1 skipped -> 3 bars: 1796370000, 1796370300, 1796370600
    assert.equal(parsed.candles.length, 3);
    assert.equal(parsed.previousClose, 2910);
    assert.equal(parsed.regularMarketPrice, 2945.6);

    const last = parsed.candles[parsed.candles.length - 1];
    assert.equal(last.time, 1796370600);
    assert.equal(last.close, 2945.6);
    assert.equal(last.high, 2945.6); // raised cleanly to include regularMarketPrice
    assert.equal(last.low, 2927);
  });

  it('supports offline OrderBlockScannerEngine feed mode toggle cleanly without network calls', () => {
    const engine = new OrderBlockScannerEngine({
      enableLiveFeed: false,
      enableBackgroundAlerts: false,
    });
    try {
      const initialMeta = engine.getScanMeta();
      assert.equal(initialMeta.adapterMode, 'simulated');
      assert.equal(initialMeta.liveCoverageCount, 0);

      const simMeta = engine.setFeedMode('simulated');
      assert.equal(simMeta.adapterMode, 'simulated');
      assert.equal(simMeta.liveCoverageCount, 0);

      const detail = engine.getSymbolDetail('RECLTD', '5m');
      assert.ok(detail);
      assert.equal(detail.dataSource, 'simulated');
      assert.equal(detail.row.dataSource, 'simulated');
    } finally {
      engine.dispose();
    }
  });
});

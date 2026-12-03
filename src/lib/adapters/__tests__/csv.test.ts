import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { analyzeSmc } from '@/lib/smc/detector';
import { parseOhlcvCsv, SAMPLE_NSE_CSV } from '../csv';

describe('OHLCV CSV adapter parser', () => {
  it('parses the built-in SAMPLE_NSE_CSV and detects Order Blocks + Liquidity', () => {
    const candles = parseOhlcvCsv(SAMPLE_NSE_CSV);
    assert.equal(candles.length, 90);
    for (let i = 1; i < candles.length; i++) {
      assert.ok(candles[i].time > candles[i - 1].time);
    }

    const analysis = analyzeSmc(candles, undefined, '5m');
    assert.ok(analysis.orderBlocks.length > 0);
    assert.ok(analysis.liquidityPools.length > 0);
  });

  it('supports ISO timestamps, tab delimiters, epoch ms, deduplication, and ascending sort', () => {
    const rows = ['datetime\tOpen\tHigh\tLow\tClose\tVol'];
    for (let i = 24; i >= 0; i--) {
      const ts = 1796269500000 + i * 60000; // epoch ms descending
      const iso = new Date(ts).toISOString();
      const base = 500 + i * 0.5;
      rows.push(`${iso}\t${base}\t${base + 2}\t${base - 1}\t${base + 1}\t5000`);
    }
    // Duplicate row to test deduplication
    rows.push(rows[2]);

    const parsed = parseOhlcvCsv(rows.join('\n'));
    assert.equal(parsed.length, 25);
    assert.ok(parsed[0].time < parsed[24].time);
  });

  it('rejects malformed CSVs cleanly', () => {
    assert.throws(() => parseOhlcvCsv('foo,bar\n1,2'), /Missing required columns/i);
    assert.throws(
      () => parseOhlcvCsv('time,open,high,low,close\n1700000000,100,101,99,100'),
      /at least 20/i,
    );

    const badHighRows = ['time,open,high,low,close'];
    for (let i = 0; i < 22; i++) {
      badHighRows.push(`${1700000000 + i * 60},100,98,95,100`);
    }
    assert.throws(() => parseOhlcvCsv(badHighRows.join('\n')), /Inconsistent candle bounds/i);
  });
});

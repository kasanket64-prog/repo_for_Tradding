import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NSE_FNO_UNIVERSE } from '@/lib/market/universe';
import {
  getNseStrikeStep,
  getUpcomingNseExpiries,
  priceOptionWithGreeks,
} from '../black-scholes';
import { SimulatedOptionChainAdapter } from '../chain';
import {
  closePaperOptionTrade,
  markPaperOptionPosition,
  openPaperOptionTrade,
} from '../paper-trader';

describe('Black-Scholes Pricing, Greeks & NSE Chain Structure', () => {
  it('satisfies put-call parity and produces valid CE/PE Greeks signs', () => {
    const spot = 534;
    const strike = 530;
    const timeYears = 21 / 365;
    const rate = 0.065;
    const iv = 0.28;

    const ce = priceOptionWithGreeks({ spot, strike, timeYears, rate, iv, type: 'CE' });
    const pe = priceOptionWithGreeks({ spot, strike, timeYears, rate, iv, type: 'PE' });

    const parityDiff = Math.abs(
      ce.price - pe.price - (spot - strike * Math.exp(-rate * timeYears)),
    );
    assert.ok(parityDiff < 0.2, `Put-Call parity diff too large: ${parityDiff}`);

    assert.ok(ce.delta > 0.4 && ce.delta < 1);
    assert.ok(pe.delta < 0 && pe.delta > -0.6);
    assert.ok(ce.gamma > 0 && pe.gamma > 0);
    assert.ok(ce.theta < 0 && pe.theta < 0);
    assert.ok(ce.vega > 0 && pe.vega > 0);
  });

  it('computes NSE strike steps and upcoming last-Thursday expiries', () => {
    assert.equal(getNseStrikeStep(45), 2.5);
    assert.equal(getNseStrikeStep(534), 20);
    assert.equal(getNseStrikeStep(1830), 50);
    assert.equal(getNseStrikeStep(4400), 100);

    const expiries = getUpcomingNseExpiries(Date.UTC(2026, 11, 3, 18, 0, 0));
    assert.equal(expiries.length, 3);
    for (const exp of expiries) {
      assert.ok(exp.dte >= 1);
      assert.match(exp.date, /^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('builds a 13-strike simulated option chain with valid bid <= ltp <= ask & spreads', () => {
    const recltd = NSE_FNO_UNIVERSE.find((s) => s.symbol === 'RECLTD');
    assert.ok(recltd);

    const adapter = new SimulatedOptionChainAdapter();
    const chain = adapter.getOptionChain(recltd, 534.2, 1.4);

    assert.equal(chain.symbol, 'RECLTD');
    assert.equal(chain.rows.length, 13);
    assert.equal(chain.rows.filter((r) => r.isAtm).length, 1);
    assert.equal(chain.sourceMode, 'simulated');
    assert.ok(chain.quoteTimestamp > 0);

    for (const row of chain.rows) {
      for (const leg of [row.call, row.put]) {
        assert.ok(leg.bid >= 0.05);
        assert.ok(leg.ltp >= leg.bid);
        assert.ok(leg.ask >= leg.ltp);
        assert.ok(leg.spreadAbs >= 0);
        assert.ok(leg.openInterest > 0);
        assert.ok(leg.volume > 0);
      }
    }
  });
});

describe('Bid/Ask Paper Option Trading Engine', () => {
  it('fills Buy at Ask, marks at Bid showing spread drag, detects stock invalidation, and settles Realized P&L at Bid', () => {
    const recltd = NSE_FNO_UNIVERSE.find((s) => s.symbol === 'RECLTD');
    assert.ok(recltd);

    const chain = new SimulatedOptionChainAdapter().getOptionChain(recltd, 534.0, 1.2);
    const atm = chain.rows.find((r) => r.isAtm);
    assert.ok(atm);

    const pos = openPaperOptionTrade({
      symbol: 'RECLTD',
      leg: atm.call,
      lots: 2,
      lotSize: chain.lotSize,
      entrySpot: 534.0,
      stockInvalidation: 528.0,
      stockTarget: 550.0,
      stockSetupDirection: 'bullish',
    });

    assert.equal(pos.quantity, 2 * chain.lotSize);
    assert.equal(pos.entryAsk, atm.call.ask);
    assert.ok(pos.entrySpreadCost > 0);

    // Immediate mark at current Bid reflects exact negative spread cost
    const immediateMark = markPaperOptionPosition(pos, atm.call.bid, 534.0);
    assert.equal(immediateMark.underlyingInvalidated, false);
    assert.equal(
      immediateMark.unrealizedPnl,
      Number(((atm.call.bid - atm.call.ask) * pos.quantity).toFixed(2)),
    );

    // Underlying breaking below stock invalidation flags underlyingInvalidated
    const invalidatedMark = markPaperOptionPosition(pos, atm.call.bid - 2, 526.5);
    assert.equal(invalidatedMark.underlyingInvalidated, true);

    // Exit at higher Bid yields expected positive realized P&L
    const exitBid = Number((pos.entryAsk + 4.5).toFixed(2));
    const closed = closePaperOptionTrade(pos, exitBid, 'Target exit @ Bid');
    assert.equal(closed.status, 'CLOSED');
    assert.equal(closed.exitBid, exitBid);
    assert.equal(
      closed.realizedPnl,
      Number(((exitBid - pos.entryAsk) * pos.quantity).toFixed(2)),
    );
  });
});

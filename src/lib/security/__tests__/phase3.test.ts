import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SimulatedNseFnoAdapter } from '@/lib/adapters/simulator';
import {
  evaluateAllUserRulesOnScan,
  resetBackgroundCooldownsForTests,
} from '@/lib/alerts/background-evaluator';
import { hashPassword } from '@/lib/auth/session';
import {
  createAlertRule,
  createUser,
  listAlertDeliveriesByUser,
} from '@/lib/db/repositories';
import { getDb } from '@/lib/db/sqlite';
import {
  parseNseFnoMasterCsv,
  reconcileUniverseWithMaster,
} from '@/lib/market/instrument-sync';
import { NSE_FNO_UNIVERSE } from '@/lib/market/universe';
import {
  exportPaperPositionsToCsv,
  summarizePaperPortfolio,
} from '@/lib/options/journal';
import {
  closePaperOptionTrade,
  openPaperOptionTrade,
} from '@/lib/options/paper-trader';
import {
  checkRateLimit,
  resetRateLimitsForTests,
} from '@/lib/security/rate-limit';
import { analyzeSmc } from '@/lib/smc/detector';
import { buildBoardRow } from '@/lib/smc/scoring';

describe('Phase 3 Hardening: Rate Limiter, Background Alerts, F&O Sync & Paper Journal', () => {
  it('enforces per-key sliding/fixed rate limits and resets after window expires', () => {
    resetRateLimitsForTests();
    const t0 = 1_796_330_000_000;

    const r1 = checkRateLimit('login:1.2.3.4', 2, 60_000, t0);
    const r2 = checkRateLimit('login:1.2.3.4', 2, 60_000, t0 + 1000);
    const r3 = checkRateLimit('login:1.2.3.4', 2, 60_000, t0 + 2000);

    assert.equal(r1.allowed, true);
    assert.equal(r1.remaining, 1);
    assert.equal(r2.allowed, true);
    assert.equal(r2.remaining, 0);
    assert.equal(r3.allowed, false);
    assert.ok(r3.retryAfterSec >= 58);

    // After 60s window expires, requests are allowed again
    const r4 = checkRateLimit('login:1.2.3.4', 2, 60_000, t0 + 61_000);
    assert.equal(r4.allowed, true);
  });

  it('evaluates enabled rules on background scans and deduplicates within cooldown window', async () => {
    resetBackgroundCooldownsForTests();
    const db = getDb(':memory:');
    try {
      const user = createUser(db, {
        email: 'bg@example.com',
        name: 'BG Alert User',
        passwordHash: hashPassword('StrongPass!2026'),
      });

      createAlertRule(db, {
        userId: user.id,
        symbol: 'RECLTD',
        timeframe: '5m',
        eventKind: 'ANY',
        direction: 'all',
        minStrength: 40,
        channel: 'in_app',
        destination: 'In-App Feed',
      });

      const adapter = new SimulatedNseFnoAdapter(180);
      const meta = adapter.getMeta('RECLTD')!;
      const candles = adapter.getCandles('RECLTD', '5m', 180);
      const row = buildBoardRow(meta, candles, analyzeSmc(candles, undefined, '5m'), '5m');

      const t0 = 1_796_330_000_000;
      const firstCount = await evaluateAllUserRulesOnScan([row], '5m', true, {
        db,
        cooldownMs: 300_000,
        nowMs: t0,
      });
      assert.equal(firstCount, 1);

      // Immediate second scan within cooldown must not duplicate
      const secondCount = await evaluateAllUserRulesOnScan([row], '5m', true, {
        db,
        cooldownMs: 300_000,
        nowMs: t0 + 15_000,
      });
      assert.equal(secondCount, 0);

      // After cooldown expires, rule can fire again
      const thirdCount = await evaluateAllUserRulesOnScan([row], '5m', true, {
        db,
        cooldownMs: 300_000,
        nowMs: t0 + 301_000,
      });
      assert.equal(thirdCount, 1);

      const deliveries = listAlertDeliveriesByUser(db, user.id);
      assert.equal(deliveries.length, 2);
    } finally {
      db.close();
    }
  });

  it('parses NSE F&O master CSV and detects lot-size changes and F&O ban symbols', () => {
    const recltd = NSE_FNO_UNIVERSE.find((s) => s.symbol === 'RECLTD')!;
    const hdfc = NSE_FNO_UNIVERSE.find((s) => s.symbol === 'HDFCBANK')!;
    const csv = [
      'SYMBOL,LOT_SIZE,SECTOR,BAN_STATUS',
      `RECLTD,${recltd.lotSize + 250},FINANCIALS,BAN`,
      `HDFCBANK,${hdfc.lotSize},BANKING,NO`,
    ].join('\n');

    const entries = parseNseFnoMasterCsv(csv);
    assert.equal(entries.length, 2);

    const reconciled = reconcileUniverseWithMaster([recltd, hdfc], entries);
    assert.equal(reconciled.lotSizeChanges.length, 1);
    assert.equal(reconciled.lotSizeChanges[0].symbol, 'RECLTD');
    assert.equal(reconciled.lotSizeChanges[0].newLotSize, recltd.lotSize + 250);
    assert.deepEqual(reconciled.bannedSymbols, ['RECLTD']);
  });

  it('summarizes paper portfolio, detects stock invalidation, and exports sanitized CSV journal', () => {
    const openPos = openPaperOptionTrade({
      symbol: 'RECLTD',
      lotSize: 1000,
      lots: 1,
      entrySpot: 530,
      stockInvalidation: 525,
      stockTarget: 550,
      stockSetupDirection: 'bullish',
      leg: {
        contractSymbol: 'RECLTD 31DEC 540 CE',
        optionType: 'CE',
        strike: 540,
        expiry: '2026-12-31',
        expiryLabel: '31 DEC',
        daysToExpiry: 28,
        bid: 18.0,
        ask: 18.2,
        ltp: 18.1,
        spreadAbs: 0.2,
        spreadPct: 1.1,
        spreadQuality: 'tight',
        volume: 100000,
        openInterest: 500000,
        oiChange: 5000,
        greeks: { delta: 0.5, gamma: 0.02, theta: -0.4, vega: 0.3, ivPct: 35 },
        quoteTimestamp: Date.now(),
      },
    });

    const toClose = openPaperOptionTrade({
      symbol: 'HDFCBANK',
      lotSize: 550,
      lots: 1,
      entrySpot: 1700,
      stockInvalidation: 1680,
      stockTarget: 1740,
      stockSetupDirection: 'bullish',
      leg: {
        contractSymbol: 'HDFCBANK 31DEC 1700 CE',
        optionType: 'CE',
        strike: 1700,
        expiry: '2026-12-31',
        expiryLabel: '31 DEC',
        daysToExpiry: 28,
        bid: 30.0,
        ask: 30.2,
        ltp: 30.1,
        spreadAbs: 0.2,
        spreadPct: 0.66,
        spreadQuality: 'tight',
        volume: 80000,
        openInterest: 400000,
        oiChange: 2000,
        greeks: { delta: 0.52, gamma: 0.01, theta: -0.5, vega: 0.8, ivPct: 24 },
        quoteTimestamp: Date.now(),
      },
    });
    const closedPos = closePaperOptionTrade(toClose, 34.2, '=HYPERLINK("evil")');

    // Spot drops below RECLTD stock invalidation 525 -> should mark invalidated
    const summary = summarizePaperPortfolio([openPos, closedPos], {
      RECLTD: 522,
      HDFCBANK: 1715,
    });

    assert.equal(summary.openCount, 1);
    assert.equal(summary.closedCount, 1);
    assert.equal(summary.deployedAskCapital, 18200);
    assert.equal(summary.realizedPnl, 2200);
    assert.equal(summary.closedWinRatePct, 100);
    assert.equal(summary.invalidatedCount, 1);

    const csv = exportPaperPositionsToCsv([openPos, closedPos]);
    assert.equal(csv.includes('RECLTD 31DEC 540 CE'), true);
    assert.equal(csv.includes('\'=HYPERLINK'), true);
  });
});

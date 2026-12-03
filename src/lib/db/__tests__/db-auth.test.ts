import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildSessionCookie,
  generateSessionToken,
  getAuthenticatedUser,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from '@/lib/auth/session';
import {
  addWatchlistSymbol,
  closePaperPositionForUser,
  createSession,
  createUser,
  deleteSessionByTokenHash,
  findUserRecordByEmail,
  insertBacktestRun,
  insertPaperPosition,
  listPaperPositionsByUser,
  listRecentBacktestRuns,
  listWatchlist,
  removeWatchlistSymbol,
} from '@/lib/db/repositories';
import { getDb } from '@/lib/db/sqlite';
import { openPaperOptionTrade } from '@/lib/options/paper-trader';

describe('SQLite Persistence, Auth Sessions, Watchlist & Paper Ledger', () => {
  it('hashes passwords securely and manages users, sessions, watchlists, paper trades, and backtest runs', () => {
    const db = getDb(':memory:');
    try {
      // 1. Password hashing + verification
      const hash = hashPassword('StrongPass!2026');
      assert.equal(verifyPassword('StrongPass!2026', hash), true);
      assert.equal(verifyPassword('WrongPass!2026', hash), false);

      // 2. User registration & duplicate check
      const user = createUser(db, {
        email: 'Trader@Example.COM',
        name: 'Aarav Patel',
        passwordHash: hash,
      });
      assert.equal(user.email, 'trader@example.com');
      assert.equal(user.tier, 'free');

      assert.throws(() => {
        createUser(db, {
          email: 'trader@example.com',
          name: 'Dup',
          passwordHash: hash,
        });
      });

      const found = findUserRecordByEmail(db, 'trader@example.com');
      assert.ok(found);
      assert.equal(found.id, user.id);

      // 3. Session create, HTTP cookie lookup, and logout delete
      const rawToken = generateSessionToken();
      const tokenHash = hashSessionToken(rawToken);
      createSession(db, {
        userId: user.id,
        tokenHash,
        expiresAt: Date.now() + 60_000,
      });

      const cookieStr = buildSessionCookie(
        rawToken,
        new Request('http://localhost:3000/api/auth/login'),
      );
      assert.equal(cookieStr.includes('HttpOnly'), true);
      assert.equal(cookieStr.includes('SameSite=Lax'), true);
      assert.equal(cookieStr.includes('Secure'), false);

      const httpsCookie = buildSessionCookie(
        rawToken,
        new Request('https://orderblock.in/api/auth/login'),
      );
      assert.equal(httpsCookie.includes('Secure'), true);

      const authReq = new Request('http://localhost:3000/api/watchlist', {
        headers: { cookie: `ob_session=${encodeURIComponent(rawToken)}` },
      });
      const resolved = getAuthenticatedUser(authReq, db);
      assert.equal(resolved?.id, user.id);

      // 4. Watchlist CRUD
      addWatchlistSymbol(db, user.id, 'recltd', 'Demand zone watch');
      addWatchlistSymbol(db, user.id, 'HDFCBANK');
      let wl = listWatchlist(db, user.id);
      assert.equal(wl.length, 2);
      assert.equal(wl.some((w) => w.symbol === 'RECLTD' && w.notes === 'Demand zone watch'), true);

      assert.equal(removeWatchlistSymbol(db, user.id, 'HDFCBANK'), true);
      wl = listWatchlist(db, user.id);
      assert.equal(wl.length, 1);
      assert.equal(wl[0].symbol, 'RECLTD');

      // 5. DB-synced Paper Option Trades
      const pos = openPaperOptionTrade({
        symbol: 'RECLTD',
        lotSize: 1000,
        lots: 1,
        entrySpot: 525,
        stockInvalidation: 515,
        stockTarget: 545,
        stockSetupDirection: 'bullish',
        leg: {
          contractSymbol: 'RECLTD 31DEC 520 CE',
          optionType: 'CE',
          strike: 520,
          expiry: '2026-12-31',
          expiryLabel: '31 DEC',
          daysToExpiry: 28,
          bid: 20.0,
          ask: 20.2,
          ltp: 20.1,
          spreadAbs: 0.2,
          spreadPct: 0.99,
          spreadQuality: 'tight',
          volume: 100_000,
          openInterest: 500_000,
          oiChange: 10_000,
          greeks: { delta: 0.56, gamma: 0.02, theta: -0.4, vega: 0.35, ivPct: 35 },
          quoteTimestamp: Date.now(),
        },
      });
      insertPaperPosition(db, user.id, pos);
      const openList = listPaperPositionsByUser(db, user.id);
      assert.equal(openList.length, 1);
      assert.equal(openList[0].status, 'OPEN');

      const closed = closePaperPositionForUser(db, user.id, pos.id, 24.2, 'Target hit');
      assert.ok(closed);
      assert.equal(closed.status, 'CLOSED');
      assert.equal(closed.realizedPnl, 4000);

      // 6. Backtest run persistence
      insertBacktestRun(db, {
        userId: user.id,
        symbol: 'RECLTD',
        timeframe: '5m',
        dataSource: 'SIMULATION',
        barsTested: 180,
        totalTrades: 6,
        winRatePct: 66.7,
        profitFactor: 2.1,
        netReturnPct: 3.4,
        maxDrawdownPct: 1.2,
      });
      const runs = listRecentBacktestRuns(db, user.id, 10);
      assert.equal(runs.length, 1);
      assert.equal(runs[0].symbol, 'RECLTD');

      // 7. Logout invalidates session
      deleteSessionByTokenHash(db, tokenHash);
      assert.equal(getAuthenticatedUser(authReq, db), null);
    } finally {
      db.close();
    }
  });
});

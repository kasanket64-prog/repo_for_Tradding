import { NextResponse } from 'next/server';
import { parseOhlcvCsv } from '@/lib/adapters/csv';
import { getAuthenticatedUser } from '@/lib/auth/session';
import { runOrderBlockBacktest } from '@/lib/backtest/engine';
import {
  insertBacktestRun,
  listRecentBacktestRuns,
} from '@/lib/db/repositories';
import { getDb } from '@/lib/db/sqlite';
import { getScannerEngine } from '@/lib/engine/scanner';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';
import type { Timeframe } from '@/lib/smc/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_TIMEFRAMES: readonly Timeframe[] = ['1m', '5m', '15m', '1h'];

function parseTimeframe(raw: unknown): Timeframe {
  return typeof raw === 'string' && VALID_TIMEFRAMES.includes(raw as Timeframe)
    ? (raw as Timeframe)
    : '5m';
}

export async function GET(request: Request) {
  const user = getAuthenticatedUser(request);
  const runs = listRecentBacktestRuns(getDb(), user?.id ?? null, 15);
  return NextResponse.json({ runs }, { status: 200 });
}

export async function POST(request: Request) {
  const rl = checkRateLimit(`backtest:run:${getClientIp(request)}`, 25, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Rate limit reached for backtest execution. Try again in a minute.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
    );
  }

  let body: {
    symbol?: unknown;
    timeframe?: unknown;
    csvText?: unknown;
    slippageBps?: unknown;
    minConfidence?: unknown;
    targetMode?: unknown;
    maxHoldBars?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const symbol =
    typeof body.symbol === 'string' && body.symbol.trim().length > 0
      ? body.symbol.trim().toUpperCase().slice(0, 32)
      : 'RECLTD';
  const timeframe = parseTimeframe(body.timeframe);
  const csvText = typeof body.csvText === 'string' ? body.csvText.trim() : '';

  let candles;
  let dataSource: 'SIMULATION' | 'CSV IMPORT' = 'SIMULATION';

  if (csvText.length > 0) {
    try {
      candles = parseOhlcvCsv(csvText);
      if (candles.length < 50) {
        return NextResponse.json(
          { error: 'CSV backtest requires at least 50 valid OHLCV rows' },
          { status: 400 },
        );
      }
      dataSource = 'CSV IMPORT';
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : 'Invalid CSV format' },
        { status: 400 },
      );
    }
  } else {
    const engine = getScannerEngine();
    const detail = engine.getSymbolDetail(symbol, timeframe);
    if (!detail) {
      return NextResponse.json(
        { error: `Unknown NSE F&O symbol: ${symbol}` },
        { status: 404 },
      );
    }
    candles = detail.candles;
    dataSource = detail.row.isCustomCsv ? 'CSV IMPORT' : 'SIMULATION';
  }

  const result = runOrderBlockBacktest(
    candles,
    { symbol, timeframe, dataSource },
    {
      slippageBps: Number.isFinite(Number(body.slippageBps))
        ? Number(body.slippageBps)
        : undefined,
      minConfidence: Number.isFinite(Number(body.minConfidence))
        ? Number(body.minConfidence)
        : undefined,
      targetMode: body.targetMode === 'TP2' ? 'TP2' : 'TP1',
      maxHoldBars: Number.isFinite(Number(body.maxHoldBars))
        ? Number(body.maxHoldBars)
        : undefined,
    },
  );

  const user = getAuthenticatedUser(request);
  const saved = insertBacktestRun(getDb(), {
    userId: user?.id ?? null,
    symbol: result.symbol,
    timeframe: result.timeframe,
    dataSource: result.dataSource,
    barsTested: result.metrics.barsTested,
    totalTrades: result.metrics.totalTrades,
    winRatePct: result.metrics.winRatePct,
    profitFactor: result.metrics.profitFactor,
    netReturnPct: result.metrics.netReturnPct,
    maxDrawdownPct: result.metrics.maxDrawdownPct,
  });

  const runs = listRecentBacktestRuns(getDb(), user?.id ?? null, 15);
  return NextResponse.json(
    { result, savedRunId: saved.id, runs },
    { status: 200 },
  );
}

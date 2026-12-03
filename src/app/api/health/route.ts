import { NextResponse } from 'next/server';
import { getLiveFeedReadiness } from '@/lib/adapters/live-registry';
import { getDb } from '@/lib/db/sqlite';
import { getScannerEngine } from '@/lib/engine/scanner';
import { getNseSessionStatus } from '@/lib/market/nse-hours';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  let dbHealthy = false;
  try {
    const row = getDb().prepare('SELECT 1 AS ok').get();
    dbHealthy = row?.ok === 1;
  } catch {
    dbHealthy = false;
  }

  const engine = getScannerEngine();
  const board = engine.getBoard({ timeframe: '5m' });
  const nseSession = getNseSessionStatus();
  const readiness = getLiveFeedReadiness();

  return NextResponse.json(
    {
      status: dbHealthy ? 'ok' : 'degraded',
      accessMode: 'FREE_OPEN_ACCESS',
      timestamp: Date.now(),
      database: {
        engine: 'node:sqlite',
        connected: dbHealthy,
      },
      scanner: {
        universeCount: board.rows.length,
        scanCount: board.scanMeta.scanCount,
        lastScanMs: board.scanMeta.lastScanMs,
        adapterMode: board.scanMeta.adapterMode,
        cadence: board.scanMeta.cadence,
      },
      nseSession,
      readiness: {
        activeFeedMode: readiness.activeFeedMode,
        configuredProviders: readiness.configuredProviders,
      },
      alerts: {
        telegramBotConfigured: Boolean((process.env.TELEGRAM_BOT_TOKEN ?? '').trim()),
        liveWebhooksEnabled: process.env.ORDERBLOCK_ENABLE_LIVE_WEBHOOKS === 'true',
      },
    },
    { status: dbHealthy ? 200 : 503 },
  );
}

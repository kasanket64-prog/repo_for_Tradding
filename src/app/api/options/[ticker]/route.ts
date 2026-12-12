import { NextRequest, NextResponse } from 'next/server';
import { getScannerEngine } from '@/lib/engine/scanner';
import { SimulatedOptionChainAdapter } from '@/lib/options/chain';
import type { Timeframe } from '@/lib/smc/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const VALID_TF = new Set<Timeframe>(['1m', '5m', '15m', '1h']);
const chainAdapter = new SimulatedOptionChainAdapter();

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ ticker: string }> },
) {
  const { ticker } = await context.params;
  const tfRaw = (request.nextUrl.searchParams.get('timeframe') ?? '5m') as Timeframe;
  const timeframe: Timeframe = VALID_TF.has(tfRaw) ? tfRaw : '5m';
  const requestedExpiry = request.nextUrl.searchParams.get('expiry') ?? undefined;

  const engine = getScannerEngine();
  const detail = await engine.getSymbolDetailLive(
    decodeURIComponent(ticker),
    timeframe,
    false,
  );

  if (!detail) {
    return NextResponse.json(
      { error: `Symbol '${ticker}' not found in NSE F&O universe or custom CSV imports.` },
      { status: 404 },
    );
  }

  const chain = chainAdapter.getOptionChain(
    detail.meta,
    detail.row.ltp,
    detail.row.rvol,
    requestedExpiry,
  );

  return NextResponse.json(chain);
}

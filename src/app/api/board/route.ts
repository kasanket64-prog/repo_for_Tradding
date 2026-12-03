import { NextRequest, NextResponse } from 'next/server';
import { getScannerEngine, type BoardQuery } from '@/lib/engine/scanner';
import type { Direction, Timeframe } from '@/lib/smc/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const VALID_TF = new Set<Timeframe>(['1m', '5m', '15m', '1h']);

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tfRaw = (searchParams.get('timeframe') ?? '5m') as Timeframe;
  const timeframe: Timeframe = VALID_TF.has(tfRaw) ? tfRaw : '5m';

  const dirRaw = searchParams.get('direction') ?? 'all';
  const direction: 'all' | Direction =
    dirRaw === 'bullish' || dirRaw === 'bearish' ? dirRaw : 'all';

  const sigRaw = searchParams.get('signal') ?? 'all';
  const signal =
    sigRaw === 'retest' ||
    sigRaw === 'sweep' ||
    sigRaw === 'fvg' ||
    sigRaw === 'structure'
      ? sigRaw
      : 'all';

  const sortByRaw = searchParams.get('sortBy') ?? 'strength';
  const sortBy: BoardQuery['sortBy'] =
    sortByRaw === 'distance' || sortByRaw === 'rvol' || sortByRaw === 'change'
      ? sortByRaw
      : 'strength';

  const sortDir = searchParams.get('sortDir') === 'asc' ? 'asc' : 'desc';

  const engine = getScannerEngine();
  const payload = engine.getBoard({
    timeframe,
    search: searchParams.get('search') ?? undefined,
    direction,
    signal,
    sector: searchParams.get('sector') ?? undefined,
    sortBy,
    sortDir,
  });

  return NextResponse.json(payload);
}

import { NextRequest, NextResponse } from 'next/server';
import { getScannerEngine } from '@/lib/engine/scanner';
import type { Timeframe } from '@/lib/smc/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const VALID_TF = new Set<Timeframe>(['1m', '5m', '15m', '1h']);

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      symbol?: string;
      name?: string;
      sector?: string;
      timeframe?: Timeframe;
      csvText?: string;
    };

    if (!body.symbol || !body.csvText) {
      return NextResponse.json(
        { error: 'Both symbol and csvText are required.' },
        { status: 400 },
      );
    }

    const timeframe: Timeframe =
      body.timeframe && VALID_TF.has(body.timeframe) ? body.timeframe : '5m';

    const engine = getScannerEngine();
    const result = engine.importCsv({
      symbol: body.symbol,
      name: body.name,
      sector: body.sector,
      timeframe,
      csvText: body.csvText,
    });

    return NextResponse.json({
      ok: true,
      ...result,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to parse or import CSV data.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

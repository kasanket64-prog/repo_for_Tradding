import { NextRequest, NextResponse } from 'next/server';
import { getScannerEngine } from '@/lib/engine/scanner';
import type { ScannerCadence, ScannerConfig } from '@/lib/smc/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      action?: 'step' | 'config' | 'mode';
      mode?: 'live' | 'simulated';
      config?: Partial<ScannerConfig>;
      cadence?: ScannerCadence;
    };

    const engine = getScannerEngine();

    if (body.action === 'step') {
      const board = engine.stepAndScan('bar');
      return NextResponse.json({
        ok: true,
        scanMeta: board.scanMeta,
        stats: board.stats,
      });
    }

    if (body.action === 'mode') {
      const mode = body.mode === 'simulated' ? 'simulated' : 'live';
      const scanMeta = engine.setFeedMode(mode);
      return NextResponse.json({
        ok: true,
        mode,
        scanMeta,
      });
    }

    const updated = engine.updateSettings(body.config, body.cadence);
    return NextResponse.json({
      ok: true,
      ...updated,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Invalid scan action payload.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

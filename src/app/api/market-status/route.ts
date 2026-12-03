import { NextResponse } from 'next/server';
import { getLiveFeedReadiness } from '@/lib/adapters/live-registry';
import { getNseSessionStatus } from '@/lib/market/nse-hours';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const nseSession = getNseSessionStatus();
  const readiness = getLiveFeedReadiness();

  return NextResponse.json(
    {
      nseSession,
      readiness,
      compliance: {
        positioning: 'PURE_TECHNICAL_SCANNER',
        sebiRaRequiredForSignals: false,
        staticIpRequiredForExecution: true,
      },
    },
    { status: 200 },
  );
}

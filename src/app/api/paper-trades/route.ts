import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/session';
import {
  closePaperPositionForUser,
  insertPaperPosition,
  listPaperPositionsByUser,
} from '@/lib/db/repositories';
import { getDb } from '@/lib/db/sqlite';
import { openPaperOptionTrade } from '@/lib/options/paper-trader';
import type { OptionLeg } from '@/lib/options/types';
import type { Direction } from '@/lib/smc/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json(
      { authenticated: false, positions: [] },
      { status: 200 },
    );
  }

  const positions = listPaperPositionsByUser(getDb(), user.id);
  return NextResponse.json({ authenticated: true, positions }, { status: 200 });
}

export async function POST(request: Request) {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  let body: {
    symbol?: unknown;
    leg?: OptionLeg;
    lots?: unknown;
    lotSize?: unknown;
    entrySpot?: unknown;
    stockInvalidation?: unknown;
    stockTarget?: unknown;
    stockSetupDirection?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const symbol = typeof body.symbol === 'string' ? body.symbol.trim().toUpperCase() : '';
  const leg = body.leg;
  const lots = Number(body.lots ?? 1);
  const lotSize = Number(body.lotSize ?? 1);
  const entrySpot = Number(body.entrySpot ?? 0);
  const stockInvalidation = Number(body.stockInvalidation ?? 0);
  const stockTarget = Number(body.stockTarget ?? 0);
  const stockSetupDirection: Direction =
    body.stockSetupDirection === 'bearish' ? 'bearish' : 'bullish';

  if (
    !symbol ||
    !leg ||
    typeof leg.contractSymbol !== 'string' ||
    !Number.isFinite(leg.ask) ||
    !Number.isFinite(leg.bid) ||
    !Number.isFinite(lots) ||
    lots < 1 ||
    !Number.isFinite(lotSize) ||
    lotSize < 1
  ) {
    return NextResponse.json(
      { error: 'Invalid paper option trade parameters' },
      { status: 400 },
    );
  }

  const pos = openPaperOptionTrade({
    symbol,
    leg,
    lots,
    lotSize,
    entrySpot,
    stockInvalidation,
    stockTarget,
    stockSetupDirection,
  });

  const saved = insertPaperPosition(getDb(), user.id, pos);
  return NextResponse.json({ position: saved }, { status: 201 });
}

export async function PATCH(request: Request) {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  let body: { id?: unknown; exitBid?: unknown; closeReason?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const id = typeof body.id === 'string' ? body.id.trim() : '';
  const exitBid = Number(body.exitBid);
  const closeReason =
    typeof body.closeReason === 'string' && body.closeReason.trim().length > 0
      ? body.closeReason.trim().slice(0, 120)
      : 'Manual exit @ Bid';

  if (!id || !Number.isFinite(exitBid) || exitBid <= 0) {
    return NextResponse.json(
      { error: 'Valid position id and positive exitBid are required' },
      { status: 400 },
    );
  }

  const closed = closePaperPositionForUser(getDb(), user.id, id, exitBid, closeReason);
  if (!closed) {
    return NextResponse.json({ error: 'Position not found' }, { status: 404 });
  }

  return NextResponse.json({ position: closed }, { status: 200 });
}

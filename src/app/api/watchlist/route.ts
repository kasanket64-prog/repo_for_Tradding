import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/session';
import {
  addWatchlistSymbol,
  listWatchlist,
  removeWatchlistSymbol,
} from '@/lib/db/repositories';
import { getDb } from '@/lib/db/sqlite';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ authenticated: false, items: [] }, { status: 200 });
  }

  const items = listWatchlist(getDb(), user.id);
  return NextResponse.json({ authenticated: true, items }, { status: 200 });
}

export async function POST(request: Request) {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  let body: { symbol?: unknown; notes?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const symbol = typeof body.symbol === 'string' ? body.symbol.trim().toUpperCase() : '';
  const notes = typeof body.notes === 'string' ? body.notes : '';
  if (!symbol || symbol.length > 32) {
    return NextResponse.json({ error: 'Valid symbol is required' }, { status: 400 });
  }

  const db = getDb();
  const item = addWatchlistSymbol(db, user.id, symbol, notes);
  const items = listWatchlist(db, user.id);
  return NextResponse.json({ item, items }, { status: 201 });
}

export async function DELETE(request: Request) {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const symbol = (searchParams.get('symbol') ?? '').trim().toUpperCase();
  if (!symbol) {
    return NextResponse.json({ error: 'symbol query parameter required' }, { status: 400 });
  }

  const db = getDb();
  const removed = removeWatchlistSymbol(db, user.id, symbol);
  const items = listWatchlist(db, user.id);
  return NextResponse.json({ removed, items }, { status: 200 });
}

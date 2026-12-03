import { NextResponse } from 'next/server';
import {
  buildSessionCookie,
  getSessionTokenFromRequest,
  hashSessionToken,
} from '@/lib/auth/session';
import { deleteSessionByTokenHash } from '@/lib/db/repositories';
import { getDb } from '@/lib/db/sqlite';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const token = getSessionTokenFromRequest(request);
  if (token) {
    const db = getDb();
    deleteSessionByTokenHash(db, hashSessionToken(token));
  }

  const res = NextResponse.json({ ok: true }, { status: 200 });
  res.headers.set('Set-Cookie', buildSessionCookie('', request, 0));
  return res;
}

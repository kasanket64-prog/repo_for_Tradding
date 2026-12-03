import { NextResponse } from 'next/server';
import {
  buildSessionCookie,
  generateSessionToken,
  hashSessionToken,
  SESSION_TTL_SECONDS,
  verifyPassword,
} from '@/lib/auth/session';
import {
  createSession,
  findUserRecordByEmail,
  purgeExpiredSessions,
} from '@/lib/db/repositories';
import { getDb } from '@/lib/db/sqlite';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const rl = checkRateLimit(`auth:login:${getClientIp(request)}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many sign-in attempts. Please try again shortly.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
    );
  }

  let body: { email?: unknown; password?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!email || !password) {
    return NextResponse.json(
      { error: 'Email and password are required' },
      { status: 400 },
    );
  }

  const db = getDb();
  const record = findUserRecordByEmail(db, email);
  if (!record || !verifyPassword(password, record.passwordHash)) {
    return NextResponse.json(
      { error: 'Invalid email or password' },
      { status: 401 },
    );
  }

  purgeExpiredSessions(db);
  const token = generateSessionToken();
  createSession(db, {
    userId: record.id,
    tokenHash: hashSessionToken(token),
    expiresAt: Date.now() + SESSION_TTL_SECONDS * 1000,
  });

  const publicUser = {
    id: record.id,
    email: record.email,
    name: record.name,
    tier: record.tier,
    createdAt: record.createdAt,
  };

  const res = NextResponse.json({ user: publicUser }, { status: 200 });
  res.headers.set('Set-Cookie', buildSessionCookie(token, request, SESSION_TTL_SECONDS));
  return res;
}

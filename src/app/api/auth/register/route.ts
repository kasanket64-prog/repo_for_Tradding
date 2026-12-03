import { NextResponse } from 'next/server';
import {
  buildSessionCookie,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  SESSION_TTL_SECONDS,
} from '@/lib/auth/session';
import {
  createSession,
  createUser,
  findUserRecordByEmail,
} from '@/lib/db/repositories';
import { getDb } from '@/lib/db/sqlite';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  const rl = checkRateLimit(`auth:register:${getClientIp(request)}`, 6, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many registration requests. Please try again shortly.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
    );
  }

  let body: { email?: unknown; name?: unknown; password?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!EMAIL_RE.test(email)) {
    return NextResponse.json({ error: 'Enter a valid email address' }, { status: 400 });
  }
  if (name.length < 2 || name.length > 60) {
    return NextResponse.json(
      { error: 'Name must be between 2 and 60 characters' },
      { status: 400 },
    );
  }
  if (password.length < 8) {
    return NextResponse.json(
      { error: 'Password must be at least 8 characters' },
      { status: 400 },
    );
  }

  const db = getDb();
  if (findUserRecordByEmail(db, email)) {
    return NextResponse.json(
      { error: 'An account with this email already exists' },
      { status: 409 },
    );
  }

  const user = createUser(db, {
    email,
    name,
    passwordHash: hashPassword(password),
    tier: 'free',
  });

  const token = generateSessionToken();
  createSession(db, {
    userId: user.id,
    tokenHash: hashSessionToken(token),
    expiresAt: Date.now() + SESSION_TTL_SECONDS * 1000,
  });

  const res = NextResponse.json({ user }, { status: 201 });
  res.headers.set('Set-Cookie', buildSessionCookie(token, request, SESSION_TTL_SECONDS));
  return res;
}

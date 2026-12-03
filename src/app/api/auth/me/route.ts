import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const user = getAuthenticatedUser(request);
  return NextResponse.json({ user: user ?? null }, { status: 200 });
}

import { NextResponse } from 'next/server';
import {
  MAX_ALERT_RULES_PER_USER,
  validateTelegramChatId,
  validateWebhookUrl,
} from '@/lib/alerts/dispatcher';
import { getAuthenticatedUser } from '@/lib/auth/session';
import {
  createAlertRule,
  deleteAlertRule,
  listAlertDeliveriesByUser,
  listAlertRulesByUser,
  toggleAlertRule,
  type AlertChannel,
  type AlertEventKind,
} from '@/lib/db/repositories';
import { getDb } from '@/lib/db/sqlite';
import type { Direction, Timeframe } from '@/lib/smc/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_TIMEFRAMES: readonly Timeframe[] = ['1m', '5m', '15m', '1h'];
const VALID_EVENTS: readonly AlertEventKind[] = [
  'OB_RETEST',
  'LIQUIDITY_SWEEP',
  'CHOCH',
  'ANY',
];
const VALID_CHANNELS: readonly AlertChannel[] = ['in_app', 'telegram', 'webhook'];

export async function GET(request: Request) {
  const user = getAuthenticatedUser(request);
  const telegramConfigured = Boolean((process.env.TELEGRAM_BOT_TOKEN ?? '').trim());
  const liveWebhooksEnabled = process.env.ORDERBLOCK_ENABLE_LIVE_WEBHOOKS === 'true';

  if (!user) {
    return NextResponse.json(
      {
        authenticated: false,
        maxRules: MAX_ALERT_RULES_PER_USER,
        rules: [],
        deliveries: [],
        telegramConfigured,
        liveWebhooksEnabled,
      },
      { status: 200 },
    );
  }

  const db = getDb();
  const rules = listAlertRulesByUser(db, user.id);
  const deliveries = listAlertDeliveriesByUser(db, user.id, 30);

  return NextResponse.json(
    {
      authenticated: true,
      maxRules: MAX_ALERT_RULES_PER_USER,
      rules,
      deliveries,
      telegramConfigured,
      liveWebhooksEnabled,
    },
    { status: 200 },
  );
}

export async function POST(request: Request) {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  let body: {
    symbol?: unknown;
    timeframe?: unknown;
    eventKind?: unknown;
    direction?: unknown;
    minStrength?: unknown;
    channel?: unknown;
    destination?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const symbol =
    typeof body.symbol === 'string' && body.symbol.trim().length > 0
      ? body.symbol.trim().toUpperCase().slice(0, 32)
      : 'ALL';
  const timeframe: Timeframe = VALID_TIMEFRAMES.includes(body.timeframe as Timeframe)
    ? (body.timeframe as Timeframe)
    : '5m';
  const eventKind: AlertEventKind = VALID_EVENTS.includes(body.eventKind as AlertEventKind)
    ? (body.eventKind as AlertEventKind)
    : 'ANY';
  const direction: 'all' | Direction =
    body.direction === 'bullish' || body.direction === 'bearish'
      ? body.direction
      : 'all';
  const minStrength = Number.isFinite(Number(body.minStrength))
    ? Math.max(40, Math.min(95, Math.floor(Number(body.minStrength))))
    : 60;
  const channel: AlertChannel = VALID_CHANNELS.includes(body.channel as AlertChannel)
    ? (body.channel as AlertChannel)
    : 'in_app';
  const destination = typeof body.destination === 'string' ? body.destination.trim() : '';

  if (channel === 'telegram' && !validateTelegramChatId(destination)) {
    return NextResponse.json(
      { error: 'Enter a valid numeric Telegram chat ID (e.g. 123456789 or -100...)' },
      { status: 400 },
    );
  }

  if (channel === 'webhook') {
    const check = validateWebhookUrl(destination);
    if (!check.valid) {
      return NextResponse.json(
        { error: check.reason ?? 'Invalid webhook URL' },
        { status: 400 },
      );
    }
  }

  const db = getDb();
  const existing = listAlertRulesByUser(db, user.id);
  if (existing.length >= MAX_ALERT_RULES_PER_USER) {
    return NextResponse.json(
      { error: `Maximum ${MAX_ALERT_RULES_PER_USER} alert rules per account reached` },
      { status: 400 },
    );
  }

  const rule = createAlertRule(db, {
    userId: user.id,
    symbol,
    timeframe,
    eventKind,
    direction,
    minStrength,
    channel,
    destination: channel === 'in_app' ? 'In-App Feed' : destination,
  });

  const rules = listAlertRulesByUser(db, user.id);
  return NextResponse.json({ rule, rules }, { status: 201 });
}

export async function PATCH(request: Request) {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  let body: { id?: unknown; enabled?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const id = typeof body.id === 'string' ? body.id.trim() : '';
  const enabled = Boolean(body.enabled);
  if (!id) {
    return NextResponse.json({ error: 'Rule id is required' }, { status: 400 });
  }

  const rule = toggleAlertRule(getDb(), user.id, id, enabled);
  if (!rule) {
    return NextResponse.json({ error: 'Alert rule not found' }, { status: 404 });
  }

  return NextResponse.json({ rule }, { status: 200 });
}

export async function DELETE(request: Request) {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const id = (searchParams.get('id') ?? '').trim();
  if (!id) {
    return NextResponse.json({ error: 'id query parameter required' }, { status: 400 });
  }

  const db = getDb();
  const removed = deleteAlertRule(db, user.id, id);
  const rules = listAlertRulesByUser(db, user.id);
  return NextResponse.json({ removed, rules }, { status: 200 });
}

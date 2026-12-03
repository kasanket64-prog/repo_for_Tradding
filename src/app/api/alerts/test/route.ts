import { NextResponse } from 'next/server';
import {
  dispatchAlert,
  evaluateAlertRules,
  formatAlertMessage,
} from '@/lib/alerts/dispatcher';
import { getAuthenticatedUser } from '@/lib/auth/session';
import {
  insertAlertDelivery,
  listAlertDeliveriesByUser,
  listAlertRulesByUser,
  markAlertRuleTriggered,
} from '@/lib/db/repositories';
import { getDb } from '@/lib/db/sqlite';
import { getScannerEngine } from '@/lib/engine/scanner';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';
import type { Timeframe } from '@/lib/smc/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_TIMEFRAMES: readonly Timeframe[] = ['1m', '5m', '15m', '1h'];

export async function POST(request: Request) {
  const user = getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const rl = checkRateLimit(`alerts:test:${user.id}:${getClientIp(request)}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Rate limit reached for manual alert evaluation. Wait briefly and retry.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
    );
  }

  let body: { timeframe?: unknown; ruleId?: unknown; forceTest?: unknown } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  const defaultTf: Timeframe = VALID_TIMEFRAMES.includes(body.timeframe as Timeframe)
    ? (body.timeframe as Timeframe)
    : '5m';
  const targetRuleId = typeof body.ruleId === 'string' ? body.ruleId.trim() : '';
  const forceTest = Boolean(body.forceTest || targetRuleId);

  const db = getDb();
  const allRules = listAlertRulesByUser(db, user.id);
  const rulesToRun = targetRuleId
    ? allRules.filter((r) => r.id === targetRuleId)
    : allRules.filter((r) => r.enabled);

  if (rulesToRun.length === 0) {
    return NextResponse.json(
      { error: 'No matching enabled alert rules found to evaluate' },
      { status: 400 },
    );
  }

  const engine = getScannerEngine();
  const evalTf = rulesToRun[0]?.timeframe ?? defaultTf;
  const board = engine.getBoard({ timeframe: evalTf });
  const isSimulated = board.scanMeta.adapterMode !== 'broker';

  const matches = evaluateAlertRules(rulesToRun, board.rows, evalTf);

  // Also check other timeframes present in user's active rules
  const otherTfs = new Set(
    rulesToRun.map((r) => r.timeframe).filter((tf) => tf !== evalTf),
  );
  for (const tf of otherTfs) {
    const tfBoard = engine.getBoard({ timeframe: tf });
    matches.push(...evaluateAlertRules(rulesToRun, tfBoard.rows, tf));
  }

  // If forceTest / Test Rule button clicked and live scan had no strict match, synthesize against matching row
  if (forceTest && matches.length === 0) {
    for (const rule of rulesToRun) {
      const tfBoard =
        rule.timeframe === evalTf ? board : engine.getBoard({ timeframe: rule.timeframe });
      const candidateRow =
        (rule.symbol !== 'ALL'
          ? tfBoard.rows.find((r) => r.symbol === rule.symbol)
          : tfBoard.rows[0]) ?? tfBoard.rows[0];
      if (candidateRow) {
        matches.push({
          rule,
          row: candidateRow,
          eventKind: rule.eventKind === 'ANY' ? 'TEST_PING' : `${rule.eventKind}_TEST`,
        });
      }
    }
  }

  for (const m of matches) {
    const message = formatAlertMessage(m.rule, m.row, m.eventKind, isSimulated);
    const dispatchRes = await dispatchAlert(m.rule, message);
    insertAlertDelivery(db, {
      ruleId: m.rule.id,
      userId: user.id,
      symbol: m.row.symbol,
      eventKind: m.eventKind,
      channel: m.rule.channel,
      status: dispatchRes.status,
      message: `${message} (${dispatchRes.detail})`,
    });
    markAlertRuleTriggered(db, m.rule.id);
  }

  const deliveries = listAlertDeliveriesByUser(db, user.id, 30);
  const rules = listAlertRulesByUser(db, user.id);

  return NextResponse.json(
    {
      triggeredCount: matches.length,
      rules,
      deliveries,
    },
    { status: 200 },
  );
}

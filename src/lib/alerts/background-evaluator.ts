import type { DatabaseSync } from 'node:sqlite';
import {
  dispatchAlert,
  evaluateAlertRules,
  formatAlertMessage,
} from '@/lib/alerts/dispatcher';
import {
  insertAlertDelivery,
  listAllEnabledAlertRules,
  markAlertRuleTriggered,
} from '@/lib/db/repositories';
import { getDb } from '@/lib/db/sqlite';
import type { BoardRow, Timeframe } from '@/lib/smc/types';

const DEFAULT_COOLDOWN_MS = 5 * 60 * 1000;
const MAX_DISPATCHES_PER_SCAN = 15;

const globalForBgAlerts = globalThis as typeof globalThis & {
  __orderblockAlertCooldowns?: Map<string, number>;
};

function getCooldownMap(): Map<string, number> {
  if (!globalForBgAlerts.__orderblockAlertCooldowns) {
    globalForBgAlerts.__orderblockAlertCooldowns = new Map();
  }
  return globalForBgAlerts.__orderblockAlertCooldowns;
}

export interface BackgroundEvalOptions {
  db?: DatabaseSync;
  cooldownMs?: number;
  nowMs?: number;
}

/**
 * Evaluates all users' enabled alert rules on the latest scanner snapshot
 * with per-(rule, symbol, timeframe) cooldown deduplication.
 */
export async function evaluateAllUserRulesOnScan(
  rows: BoardRow[],
  timeframe: Timeframe,
  isSimulated: boolean,
  options: BackgroundEvalOptions = {},
): Promise<number> {
  const db = options.db ?? getDb();
  const cooldownMs = Math.max(0, options.cooldownMs ?? DEFAULT_COOLDOWN_MS);
  const nowMs = options.nowMs ?? Date.now();

  const enabledRules = listAllEnabledAlertRules(db);
  if (enabledRules.length === 0 || rows.length === 0) {
    return 0;
  }

  const matches = evaluateAlertRules(enabledRules, rows, timeframe);
  if (matches.length === 0) {
    return 0;
  }

  const cooldowns = getCooldownMap();
  let dispatchedCount = 0;

  for (const match of matches) {
    if (dispatchedCount >= MAX_DISPATCHES_PER_SCAN) break;

    const dedupeKey = `${match.rule.id}:${match.row.symbol}:${timeframe}`;
    const lastSentInMem = cooldowns.get(dedupeKey) ?? 0;
    const recentInMem = cooldownMs > 0 && nowMs - lastSentInMem < cooldownMs;
    const recentInDbForSingleSymbol =
      match.rule.symbol !== 'ALL' &&
      cooldownMs > 0 &&
      match.rule.lastTriggeredAt !== null &&
      nowMs - match.rule.lastTriggeredAt < cooldownMs;

    if (recentInMem || recentInDbForSingleSymbol) {
      continue;
    }

    cooldowns.set(dedupeKey, nowMs);
    const msg = formatAlertMessage(
      match.rule,
      match.row,
      match.eventKind,
      isSimulated,
    );
    const res = await dispatchAlert(match.rule, msg);

    insertAlertDelivery(db, {
      ruleId: match.rule.id,
      userId: match.rule.userId,
      symbol: match.row.symbol,
      eventKind: match.eventKind,
      channel: match.rule.channel,
      status: res.status,
      message: `${msg} (${res.detail})`,
    });
    markAlertRuleTriggered(db, match.rule.id, nowMs);
    dispatchedCount += 1;
  }

  // Bound cooldown cache size across long-running servers
  if (cooldowns.size > 5000) {
    for (const [k, ts] of cooldowns.entries()) {
      if (nowMs - ts >= cooldownMs) {
        cooldowns.delete(k);
      }
    }
  }

  return dispatchedCount;
}

export function resetBackgroundCooldownsForTests(): void {
  getCooldownMap().clear();
}

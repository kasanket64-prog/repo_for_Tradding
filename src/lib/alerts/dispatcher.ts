import crypto from 'node:crypto';
import type {
  AlertDeliveryRecord,
  AlertRuleRecord,
} from '@/lib/db/repositories';
import type { BoardRow, Timeframe } from '@/lib/smc/types';

export const MAX_ALERT_RULES_PER_USER = 25;

export interface WebhookValidationResult {
  valid: boolean;
  reason?: string;
}

export interface EvaluatedAlertMatch {
  rule: AlertRuleRecord;
  row: BoardRow;
  eventKind: string;
}

export interface DispatchResult {
  status: AlertDeliveryRecord['status'];
  detail: string;
}

function isPrivateOrLocalIp(host: string): boolean {
  const bare = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    bare === 'localhost' ||
    bare === '0.0.0.0' ||
    bare === '::1' ||
    bare.endsWith('.local') ||
    bare.endsWith('.internal') ||
    bare.endsWith('.localhost')
  ) {
    return true;
  }

  // IPv4 literal checks
  const ipv4 = bare.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const o1 = Number(ipv4[1]);
    const o2 = Number(ipv4[2]);
    if (o1 === 127 || o1 === 10 || o1 === 0) return true;
    if (o1 === 169 && o2 === 254) return true;
    if (o1 === 192 && o2 === 168) return true;
    if (o1 === 172 && o2 >= 16 && o2 <= 31) return true;
  }

  // Unique local / link-local IPv6
  if (bare.startsWith('fe80:') || bare.startsWith('fc') || bare.startsWith('fd')) {
    return true;
  }

  return false;
}

export function validateWebhookUrl(rawUrl: string): WebhookValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, reason: 'Webhook HTTPS URL is required' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'Invalid webhook URL syntax' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Webhook URL must use https:// protocol' };
  }

  if (!parsed.hostname || isPrivateOrLocalIp(parsed.hostname)) {
    return {
      valid: false,
      reason: 'Private, loopback, link-local, and internal hostnames are blocked',
    };
  }

  return { valid: true };
}

export function validateTelegramChatId(chatId: string): boolean {
  return /^-?\d{5,20}$/.test(chatId.trim());
}

export function detectRowAlertEvent(row: BoardRow): string | null {
  if (row.primaryOb?.status === 'retesting') return 'OB_RETEST';
  if (row.recentSweep && row.nearestLiquidity?.sweepReclaimed) return 'LIQUIDITY_SWEEP';
  if (row.latestBreak?.kind === 'CHoCH') return 'CHOCH';
  if (row.primaryOb !== null) return 'OB_SETUP';
  return null;
}

function rowMatchesEventKind(row: BoardRow, eventKind: AlertRuleRecord['eventKind']): string | null {
  if (eventKind === 'OB_RETEST') {
    return row.primaryOb?.status === 'retesting' ? 'OB_RETEST' : null;
  }
  if (eventKind === 'LIQUIDITY_SWEEP') {
    return row.recentSweep && row.nearestLiquidity?.sweepReclaimed
      ? 'LIQUIDITY_SWEEP'
      : null;
  }
  if (eventKind === 'CHOCH') {
    return row.latestBreak?.kind === 'CHoCH' ? 'CHOCH' : null;
  }
  return detectRowAlertEvent(row);
}

export function evaluateAlertRules(
  rules: AlertRuleRecord[],
  rows: BoardRow[],
  timeframe: Timeframe,
): EvaluatedAlertMatch[] {
  const matches: EvaluatedAlertMatch[] = [];

  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (rule.timeframe !== timeframe) continue;

    for (const row of rows) {
      if (rule.symbol !== 'ALL' && rule.symbol !== row.symbol) continue;
      if (rule.direction !== 'all' && rule.direction !== row.direction) continue;
      if (row.strengthScore < rule.minStrength) continue;

      const matchedEvent = rowMatchesEventKind(row, rule.eventKind);
      if (!matchedEvent) continue;

      matches.push({ rule, row, eventKind: matchedEvent });
      // Cap matches per rule to top 3 strongest symbols on one evaluation
      if (matches.filter((m) => m.rule.id === rule.id).length >= 3) {
        break;
      }
    }
  }

  return matches;
}

export function formatAlertMessage(
  rule: AlertRuleRecord,
  row: BoardRow,
  eventKind: string,
  isSimulated = true,
): string {
  const sourceTag = isSimulated ? '[SIMULATION]' : '[LIVE]';
  const obPart = row.primaryOb
    ? `OB ₹${row.primaryOb.bottom.toFixed(1)}–₹${row.primaryOb.top.toFixed(1)}`
    : 'Structure Setup';
  return `${sourceTag} ${row.symbol} (${rule.timeframe}) · ${eventKind} · ${row.direction.toUpperCase()} Strength ${row.strengthScore} · LTP ₹${row.ltp.toFixed(2)} · ${obPart} · Inv ₹${row.invalidationPrice.toFixed(1)} · Objective SMC alert (Not SEBI advice)`;
}

export async function dispatchAlert(
  rule: AlertRuleRecord,
  message: string,
  env: Record<string, string | undefined> = process.env,
): Promise<DispatchResult> {
  if (rule.channel === 'in_app') {
    return {
      status: 'DELIVERED',
      detail: 'Delivered to in-app alert feed',
    };
  }

  if (rule.channel === 'telegram') {
    if (!validateTelegramChatId(rule.destination)) {
      return {
        status: 'FAILED',
        detail: 'Invalid Telegram numeric chat ID',
      };
    }

    const botToken = (env.TELEGRAM_BOT_TOKEN ?? '').trim();
    if (!botToken) {
      return {
        status: 'SIMULATED_DRY_RUN',
        detail: 'TELEGRAM_BOT_TOKEN not configured — recorded dry-run preview',
      };
    }

    try {
      const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: rule.destination.trim(),
          text: message,
          disable_web_page_preview: true,
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        return {
          status: 'FAILED',
          detail: `Telegram Bot API HTTP ${res.status}`,
        };
      }
      return {
        status: 'DELIVERED',
        detail: `Delivered to Telegram chat ${rule.destination}`,
      };
    } catch (err) {
      return {
        status: 'FAILED',
        detail: err instanceof Error ? err.message : 'Telegram dispatch error',
      };
    }
  }

  // HTTPS Webhook channel
  const check = validateWebhookUrl(rule.destination);
  if (!check.valid) {
    return {
      status: 'FAILED',
      detail: check.reason ?? 'Invalid webhook destination',
    };
  }

  if (env.ORDERBLOCK_ENABLE_LIVE_WEBHOOKS !== 'true') {
    return {
      status: 'SIMULATED_DRY_RUN',
      detail: 'Live webhooks disabled — recorded dry-run preview',
    };
  }

  try {
    const signingSecret = env.ORDERBLOCK_WEBHOOK_SECRET ?? 'orderblock-webhook';
    const body = JSON.stringify({
      ruleId: rule.id,
      symbol: rule.symbol,
      timeframe: rule.timeframe,
      eventKind: rule.eventKind,
      message,
      timestamp: Date.now(),
    });
    const sig = crypto.createHmac('sha256', signingSecret).update(body).digest('hex');

    const res = await fetch(rule.destination.trim(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-OrderBlock-Signature': sig,
      },
      body,
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      return {
        status: 'FAILED',
        detail: `Webhook endpoint returned HTTP ${res.status}`,
      };
    }

    return {
      status: 'DELIVERED',
      detail: `Delivered to HTTPS webhook (${res.status})`,
    };
  } catch (err) {
    return {
      status: 'FAILED',
      detail: err instanceof Error ? err.message : 'Webhook request failed',
    };
  }
}

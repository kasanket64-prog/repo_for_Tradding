import crypto from 'node:crypto';
import type { DatabaseSync, SQLOutputValue } from 'node:sqlite';
import { closePaperOptionTrade } from '@/lib/options/paper-trader';
import type { OptionType, PaperOptionPosition } from '@/lib/options/types';
import type { Direction, Timeframe } from '@/lib/smc/types';

export type UserTier = 'free' | 'pro';
export type AlertChannel = 'in_app' | 'telegram' | 'webhook';
export type AlertEventKind = 'OB_RETEST' | 'LIQUIDITY_SWEEP' | 'CHOCH' | 'ANY';

export interface AlertRuleRecord {
  id: string;
  userId: string;
  symbol: string;
  timeframe: Timeframe;
  eventKind: AlertEventKind;
  direction: 'all' | Direction;
  minStrength: number;
  channel: AlertChannel;
  destination: string;
  enabled: boolean;
  createdAt: number;
  lastTriggeredAt: number | null;
}

export interface AlertDeliveryRecord {
  id: string;
  ruleId: string;
  userId: string;
  symbol: string;
  eventKind: string;
  channel: AlertChannel;
  status: 'DELIVERED' | 'SIMULATED_DRY_RUN' | 'FAILED';
  message: string;
  createdAt: number;
}

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  tier: UserTier;
  createdAt: number;
}

export interface UserRecord extends PublicUser {
  passwordHash: string;
}

export interface SessionRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: number;
  createdAt: number;
}

export interface WatchlistItem {
  symbol: string;
  notes: string;
  createdAt: number;
}

export interface SavedBacktestSummary {
  id: string;
  userId: string | null;
  symbol: string;
  timeframe: string;
  dataSource: string;
  barsTested: number;
  totalTrades: number;
  winRatePct: number;
  profitFactor: number;
  netReturnPct: number;
  maxDrawdownPct: number;
  createdAt: number;
}

type RowObj = Record<string, SQLOutputValue>;

function str(v: SQLOutputValue): string {
  return typeof v === 'string' ? v : String(v ?? '');
}

function num(v: SQLOutputValue): number {
  return typeof v === 'number' ? v : Number(v ?? 0);
}

function optStr(v: SQLOutputValue): string | undefined {
  return typeof v === 'string' ? v : undefined;
}

function optNum(v: SQLOutputValue): number | undefined {
  return typeof v === 'number' ? v : undefined;
}

function toPublicUser(row: RowObj): PublicUser {
  const tierRaw = str(row.tier);
  return {
    id: str(row.id),
    email: str(row.email),
    name: str(row.name),
    tier: tierRaw === 'pro' ? 'pro' : 'free',
    createdAt: num(row.created_at),
  };
}

function toPaperPosition(row: RowObj): PaperOptionPosition {
  const optionType: OptionType = str(row.option_type) === 'PE' ? 'PE' : 'CE';
  const dir: Direction =
    str(row.stock_setup_direction) === 'bearish' ? 'bearish' : 'bullish';
  const status = str(row.status) === 'CLOSED' ? 'CLOSED' : 'OPEN';

  const pos: PaperOptionPosition = {
    id: str(row.id),
    symbol: str(row.symbol),
    contractSymbol: str(row.contract_symbol),
    optionType,
    strike: num(row.strike),
    expiry: str(row.expiry),
    expiryLabel: str(row.expiry_label),
    lots: num(row.lots),
    lotSize: num(row.lot_size),
    quantity: num(row.quantity),
    side: 'BUY',
    entryAsk: num(row.entry_ask),
    entryBid: num(row.entry_bid),
    entrySpreadCost: num(row.entry_spread_cost),
    entrySpot: num(row.entry_spot),
    stockInvalidation: num(row.stock_invalidation),
    stockTarget: num(row.stock_target),
    stockSetupDirection: dir,
    openedAt: num(row.opened_at),
    status,
  };

  const exitBid = optNum(row.exit_bid);
  const closedAt = optNum(row.closed_at);
  const realizedPnl = optNum(row.realized_pnl);
  const closeReason = optStr(row.close_reason);

  if (exitBid !== undefined) pos.exitBid = exitBid;
  if (closedAt !== undefined) pos.closedAt = closedAt;
  if (realizedPnl !== undefined) pos.realizedPnl = realizedPnl;
  if (closeReason !== undefined) pos.closeReason = closeReason;

  return pos;
}

// ---------- Users & Sessions ----------

export function createUser(
  db: DatabaseSync,
  input: { email: string; name: string; passwordHash: string; tier?: UserTier },
): PublicUser {
  const id = `usr_${crypto.randomUUID()}`;
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  const tier: UserTier = input.tier === 'pro' ? 'pro' : 'free';
  const createdAt = Date.now();

  db.prepare(
    `INSERT INTO users (id, email, name, password_hash, tier, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(id, email, name, input.passwordHash, tier, createdAt);

  return { id, email, name, tier, createdAt };
}

export function findUserRecordByEmail(
  db: DatabaseSync,
  email: string,
): UserRecord | null {
  const row = db
    .prepare(
      `SELECT id, email, name, password_hash, tier, created_at
       FROM users
       WHERE email = ?`,
    )
    .get(email.trim().toLowerCase());

  if (!row) return null;
  return {
    ...toPublicUser(row),
    passwordHash: str(row.password_hash),
  };
}

export function findUserById(db: DatabaseSync, id: string): PublicUser | null {
  const row = db
    .prepare(
      `SELECT id, email, name, tier, created_at
       FROM users
       WHERE id = ?`,
    )
    .get(id);

  return row ? toPublicUser(row) : null;
}

export function createSession(
  db: DatabaseSync,
  input: { userId: string; tokenHash: string; expiresAt: number },
): SessionRecord {
  const id = `ses_${crypto.randomUUID()}`;
  const createdAt = Date.now();

  db.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(id, input.userId, input.tokenHash, input.expiresAt, createdAt);

  return {
    id,
    userId: input.userId,
    tokenHash: input.tokenHash,
    expiresAt: input.expiresAt,
    createdAt,
  };
}

export function findUserBySessionTokenHash(
  db: DatabaseSync,
  tokenHash: string,
  nowMs = Date.now(),
): PublicUser | null {
  const row = db
    .prepare(
      `SELECT s.id AS session_id, s.expires_at AS expires_at,
              u.id, u.email, u.name, u.tier, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
    )
    .get(tokenHash);

  if (!row) return null;
  if (num(row.expires_at) <= nowMs) {
    db.prepare(`DELETE FROM sessions WHERE id = ?`).run(str(row.session_id));
    return null;
  }

  return toPublicUser(row);
}

export function deleteSessionByTokenHash(
  db: DatabaseSync,
  tokenHash: string,
): void {
  db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
}

export function purgeExpiredSessions(
  db: DatabaseSync,
  nowMs = Date.now(),
): void {
  db.prepare(`DELETE FROM sessions WHERE expires_at <= ?`).run(nowMs);
}

// ---------- Watchlists ----------

export function listWatchlist(
  db: DatabaseSync,
  userId: string,
): WatchlistItem[] {
  const rows = db
    .prepare(
      `SELECT symbol, notes, created_at
       FROM watchlists
       WHERE user_id = ?
       ORDER BY created_at DESC`,
    )
    .all(userId);

  return rows.map((row) => ({
    symbol: str(row.symbol),
    notes: str(row.notes),
    createdAt: num(row.created_at),
  }));
}

export function addWatchlistSymbol(
  db: DatabaseSync,
  userId: string,
  symbol: string,
  notes = '',
): WatchlistItem {
  const cleanSymbol = symbol.trim().toUpperCase();
  const createdAt = Date.now();
  const cleanNotes = notes.trim().slice(0, 240);

  db.prepare(
    `INSERT INTO watchlists (user_id, symbol, notes, created_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, symbol) DO UPDATE SET notes = excluded.notes`,
  ).run(userId, cleanSymbol, cleanNotes, createdAt);

  return { symbol: cleanSymbol, notes: cleanNotes, createdAt };
}

export function removeWatchlistSymbol(
  db: DatabaseSync,
  userId: string,
  symbol: string,
): boolean {
  const res = db
    .prepare(`DELETE FROM watchlists WHERE user_id = ? AND symbol = ?`)
    .run(userId, symbol.trim().toUpperCase());
  return Number(res.changes) > 0;
}

// ---------- Paper Option Positions ----------

export function listPaperPositionsByUser(
  db: DatabaseSync,
  userId: string,
): PaperOptionPosition[] {
  const rows = db
    .prepare(
      `SELECT *
       FROM paper_positions
       WHERE user_id = ?
       ORDER BY opened_at DESC
       LIMIT 100`,
    )
    .all(userId);

  return rows.map(toPaperPosition);
}

export function insertPaperPosition(
  db: DatabaseSync,
  userId: string,
  pos: PaperOptionPosition,
): PaperOptionPosition {
  db.prepare(
    `INSERT INTO paper_positions (
      id, user_id, symbol, contract_symbol, option_type, strike, expiry, expiry_label,
      lots, lot_size, quantity, side, entry_ask, entry_bid, entry_spread_cost, entry_spot,
      stock_invalidation, stock_target, stock_setup_direction, opened_at, status,
      exit_bid, closed_at, realized_pnl, close_reason
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    pos.id,
    userId,
    pos.symbol,
    pos.contractSymbol,
    pos.optionType,
    pos.strike,
    pos.expiry,
    pos.expiryLabel,
    pos.lots,
    pos.lotSize,
    pos.quantity,
    pos.side,
    pos.entryAsk,
    pos.entryBid,
    pos.entrySpreadCost,
    pos.entrySpot,
    pos.stockInvalidation,
    pos.stockTarget,
    pos.stockSetupDirection,
    pos.openedAt,
    pos.status,
    pos.exitBid ?? null,
    pos.closedAt ?? null,
    pos.realizedPnl ?? null,
    pos.closeReason ?? null,
  );

  return pos;
}

export function closePaperPositionForUser(
  db: DatabaseSync,
  userId: string,
  positionId: string,
  exitBid: number,
  closeReason = 'Manual exit @ Bid',
): PaperOptionPosition | null {
  const row = db
    .prepare(`SELECT * FROM paper_positions WHERE id = ? AND user_id = ?`)
    .get(positionId, userId);

  if (!row) return null;
  const current = toPaperPosition(row);
  if (current.status === 'CLOSED') return current;

  const closed = closePaperOptionTrade(current, exitBid, closeReason);

  db.prepare(
    `UPDATE paper_positions
     SET status = ?, exit_bid = ?, closed_at = ?, realized_pnl = ?, close_reason = ?
     WHERE id = ? AND user_id = ?`,
  ).run(
    closed.status,
    closed.exitBid ?? null,
    closed.closedAt ?? null,
    closed.realizedPnl ?? null,
    closed.closeReason ?? null,
    positionId,
    userId,
  );

  return closed;
}

// ---------- Backtest Runs ----------

export function insertBacktestRun(
  db: DatabaseSync,
  input: Omit<SavedBacktestSummary, 'id' | 'createdAt'>,
): SavedBacktestSummary {
  const id = `bt_${crypto.randomUUID()}`;
  const createdAt = Date.now();

  db.prepare(
    `INSERT INTO backtest_runs (
      id, user_id, symbol, timeframe, data_source, bars_tested, total_trades,
      win_rate_pct, profit_factor, net_return_pct, max_drawdown_pct, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.userId,
    input.symbol,
    input.timeframe,
    input.dataSource,
    input.barsTested,
    input.totalTrades,
    input.winRatePct,
    input.profitFactor,
    input.netReturnPct,
    input.maxDrawdownPct,
    createdAt,
  );

  return { id, createdAt, ...input };
}

export function listRecentBacktestRuns(
  db: DatabaseSync,
  userId?: string | null,
  limit = 15,
): SavedBacktestSummary[] {
  const capped = Math.max(1, Math.min(50, limit));
  const rows = userId
    ? db
        .prepare(
          `SELECT * FROM backtest_runs
           WHERE user_id = ? OR user_id IS NULL
           ORDER BY created_at DESC
           LIMIT ?`,
        )
        .all(userId, capped)
    : db
        .prepare(
          `SELECT * FROM backtest_runs
           ORDER BY created_at DESC
           LIMIT ?`,
        )
        .all(capped);

  return rows.map((row) => ({
    id: str(row.id),
    userId: optStr(row.user_id) ?? null,
    symbol: str(row.symbol),
    timeframe: str(row.timeframe),
    dataSource: str(row.data_source),
    barsTested: num(row.bars_tested),
    totalTrades: num(row.total_trades),
    winRatePct: num(row.win_rate_pct),
    profitFactor: num(row.profit_factor),
    netReturnPct: num(row.net_return_pct),
    maxDrawdownPct: num(row.max_drawdown_pct),
    createdAt: num(row.created_at),
  }));
}

// ---------- Alert Rules & Deliveries ----------

function toAlertRuleRecord(row: RowObj): AlertRuleRecord {
  const tfRaw = str(row.timeframe);
  const timeframe: Timeframe =
    tfRaw === '1m' || tfRaw === '5m' || tfRaw === '15m' || tfRaw === '1h'
      ? tfRaw
      : '5m';
  const evRaw = str(row.event_kind);
  const eventKind: AlertEventKind =
    evRaw === 'OB_RETEST' ||
    evRaw === 'LIQUIDITY_SWEEP' ||
    evRaw === 'CHOCH' ||
    evRaw === 'ANY'
      ? evRaw
      : 'ANY';
  const dirRaw = str(row.direction);
  const direction: 'all' | Direction =
    dirRaw === 'bullish' || dirRaw === 'bearish' ? dirRaw : 'all';
  const chRaw = str(row.channel);
  const channel: AlertChannel =
    chRaw === 'telegram' || chRaw === 'webhook' ? chRaw : 'in_app';

  return {
    id: str(row.id),
    userId: str(row.user_id),
    symbol: str(row.symbol),
    timeframe,
    eventKind,
    direction,
    minStrength: num(row.min_strength),
    channel,
    destination: str(row.destination),
    enabled: num(row.enabled) !== 0,
    createdAt: num(row.created_at),
    lastTriggeredAt: optNum(row.last_triggered_at) ?? null,
  };
}

export function listAlertRulesByUser(
  db: DatabaseSync,
  userId: string,
): AlertRuleRecord[] {
  const rows = db
    .prepare(
      `SELECT * FROM alert_rules
       WHERE user_id = ?
       ORDER BY created_at DESC`,
    )
    .all(userId);
  return rows.map(toAlertRuleRecord);
}

export function listAllEnabledAlertRules(db: DatabaseSync): AlertRuleRecord[] {
  const rows = db
    .prepare(
      `SELECT * FROM alert_rules
       WHERE enabled = 1
       ORDER BY created_at DESC
       LIMIT 500`,
    )
    .all();
  return rows.map(toAlertRuleRecord);
}

export function createAlertRule(
  db: DatabaseSync,
  input: {
    userId: string;
    symbol: string;
    timeframe: Timeframe;
    eventKind: AlertEventKind;
    direction: 'all' | Direction;
    minStrength: number;
    channel: AlertChannel;
    destination: string;
  },
): AlertRuleRecord {
  const id = `rule_${crypto.randomUUID()}`;
  const createdAt = Date.now();
  const cleanSym = input.symbol.trim().toUpperCase() || 'ALL';
  const cleanStrength = Math.max(40, Math.min(95, Math.floor(input.minStrength)));
  const cleanDest = input.destination.trim().slice(0, 300);

  db.prepare(
    `INSERT INTO alert_rules (
      id, user_id, symbol, timeframe, event_kind, direction, min_strength,
      channel, destination, enabled, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
  ).run(
    id,
    input.userId,
    cleanSym,
    input.timeframe,
    input.eventKind,
    input.direction,
    cleanStrength,
    input.channel,
    cleanDest,
    createdAt,
  );

  return {
    id,
    userId: input.userId,
    symbol: cleanSym,
    timeframe: input.timeframe,
    eventKind: input.eventKind,
    direction: input.direction,
    minStrength: cleanStrength,
    channel: input.channel,
    destination: cleanDest,
    enabled: true,
    createdAt,
    lastTriggeredAt: null,
  };
}

export function toggleAlertRule(
  db: DatabaseSync,
  userId: string,
  ruleId: string,
  enabled: boolean,
): AlertRuleRecord | null {
  db.prepare(
    `UPDATE alert_rules SET enabled = ? WHERE id = ? AND user_id = ?`,
  ).run(enabled ? 1 : 0, ruleId, userId);

  const row = db
    .prepare(`SELECT * FROM alert_rules WHERE id = ? AND user_id = ?`)
    .get(ruleId, userId);
  return row ? toAlertRuleRecord(row) : null;
}

export function deleteAlertRule(
  db: DatabaseSync,
  userId: string,
  ruleId: string,
): boolean {
  const res = db
    .prepare(`DELETE FROM alert_rules WHERE id = ? AND user_id = ?`)
    .run(ruleId, userId);
  return Number(res.changes) > 0;
}

export function markAlertRuleTriggered(
  db: DatabaseSync,
  ruleId: string,
  triggeredAt = Date.now(),
): void {
  db.prepare(`UPDATE alert_rules SET last_triggered_at = ? WHERE id = ?`).run(
    triggeredAt,
    ruleId,
  );
}

export function insertAlertDelivery(
  db: DatabaseSync,
  input: {
    ruleId: string;
    userId: string;
    symbol: string;
    eventKind: string;
    channel: AlertChannel;
    status: 'DELIVERED' | 'SIMULATED_DRY_RUN' | 'FAILED';
    message: string;
  },
): AlertDeliveryRecord {
  const id = `del_${crypto.randomUUID()}`;
  const createdAt = Date.now();

  db.prepare(
    `INSERT INTO alert_deliveries (
      id, rule_id, user_id, symbol, event_kind, channel, status, message, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.ruleId,
    input.userId,
    input.symbol,
    input.eventKind,
    input.channel,
    input.status,
    input.message.slice(0, 500),
    createdAt,
  );

  return { id, createdAt, ...input };
}

export function listAlertDeliveriesByUser(
  db: DatabaseSync,
  userId: string,
  limit = 30,
): AlertDeliveryRecord[] {
  const capped = Math.max(1, Math.min(100, limit));
  const rows = db
    .prepare(
      `SELECT * FROM alert_deliveries
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT ?`,
    )
    .all(userId, capped);

  return rows.map((row) => {
    const chRaw = str(row.channel);
    const channel: AlertChannel =
      chRaw === 'telegram' || chRaw === 'webhook' ? chRaw : 'in_app';
    const stRaw = str(row.status);
    const status: AlertDeliveryRecord['status'] =
      stRaw === 'DELIVERED' || stRaw === 'FAILED' ? stRaw : 'SIMULATED_DRY_RUN';
    return {
      id: str(row.id),
      ruleId: str(row.rule_id),
      userId: str(row.user_id),
      symbol: str(row.symbol),
      eventKind: str(row.event_kind),
      channel,
      status,
      message: str(row.message),
      createdAt: num(row.created_at),
    };
  });
}

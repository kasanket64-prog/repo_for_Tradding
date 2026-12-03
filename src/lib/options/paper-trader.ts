import type { Direction } from '@/lib/smc/types';
import type { OptionLeg, PaperOptionPosition } from './types';

export const PAPER_STORAGE_KEY = 'orderblock.paperOptions.v1';

export interface OpenPaperTradeInput {
  symbol: string;
  leg: OptionLeg;
  lots: number;
  lotSize: number;
  entrySpot: number;
  stockInvalidation: number;
  stockTarget: number;
  stockSetupDirection: Direction;
}

export interface MarkedPaperPosition {
  position: PaperOptionPosition;
  markBid: number;
  unrealizedPnl: number;
  unrealizedPnlPct: number;
  underlyingInvalidated: boolean;
}

/**
 * Opens a long option paper position filling at ASK and recording immediate bid-ask spread cost.
 */
export function openPaperOptionTrade(
  input: OpenPaperTradeInput,
): PaperOptionPosition {
  const lots = Math.max(1, Math.min(50, Math.floor(input.lots)));
  const lotSize = Math.max(1, Math.floor(input.lotSize));
  const quantity = lots * lotSize;
  const entryAsk = input.leg.ask;
  const entryBid = input.leg.bid;
  const entrySpreadCost = Number(
    (Math.max(0, entryAsk - entryBid) * quantity).toFixed(2),
  );
  const now = Date.now();

  return {
    id: `paper-${input.symbol}-${input.leg.strike}${input.leg.optionType}-${now}-${Math.floor(Math.random() * 1000)}`,
    symbol: input.symbol,
    contractSymbol: input.leg.contractSymbol,
    optionType: input.leg.optionType,
    strike: input.leg.strike,
    expiry: input.leg.expiry,
    expiryLabel: input.leg.expiryLabel,
    lots,
    lotSize,
    quantity,
    side: 'BUY',
    entryAsk,
    entryBid,
    entrySpreadCost,
    entrySpot: Number(input.entrySpot.toFixed(2)),
    stockInvalidation: Number(input.stockInvalidation.toFixed(2)),
    stockTarget: Number(input.stockTarget.toFixed(2)),
    stockSetupDirection: input.stockSetupDirection,
    openedAt: now,
    status: 'OPEN',
  };
}

/**
 * Marks an open paper option position at current BID and checks underlying stock invalidation.
 */
export function markPaperOptionPosition(
  position: PaperOptionPosition,
  currentBid: number,
  currentSpot: number,
): MarkedPaperPosition {
  const markBid = Number(Math.max(0.05, currentBid).toFixed(2));
  const unrealizedPnl = Number(
    ((markBid - position.entryAsk) * position.quantity).toFixed(2),
  );
  const costBasis = Math.max(0.05, position.entryAsk * position.quantity);
  const unrealizedPnlPct = Number(((unrealizedPnl / costBasis) * 100).toFixed(2));

  const underlyingInvalidated =
    position.stockSetupDirection === 'bullish'
      ? currentSpot < position.stockInvalidation
      : currentSpot > position.stockInvalidation;

  return {
    position,
    markBid,
    unrealizedPnl,
    unrealizedPnlPct,
    underlyingInvalidated,
  };
}

/**
 * Closes an open paper option position at current BID.
 */
export function closePaperOptionTrade(
  position: PaperOptionPosition,
  exitBid: number,
  closeReason = 'Manual exit @ Bid',
): PaperOptionPosition {
  const cleanBid = Number(Math.max(0.05, exitBid).toFixed(2));
  const realizedPnl = Number(
    ((cleanBid - position.entryAsk) * position.quantity).toFixed(2),
  );

  return {
    ...position,
    status: 'CLOSED',
    exitBid: cleanBid,
    closedAt: Date.now(),
    realizedPnl,
    closeReason,
  };
}

export function loadPaperPositions(): PaperOptionPosition[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PAPER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PaperOptionPosition[]) : [];
  } catch {
    return [];
  }
}

export function savePaperPositions(positions: PaperOptionPosition[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      PAPER_STORAGE_KEY,
      JSON.stringify(positions.slice(0, 100)),
    );
  } catch {
    // Ignore localStorage quota or private mode failures
  }
}

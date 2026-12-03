import {
  markPaperOptionPosition,
  type MarkedPaperPosition,
} from '@/lib/options/paper-trader';
import type { PaperOptionPosition } from '@/lib/options/types';

export interface PaperPortfolioSummary {
  openCount: number;
  closedCount: number;
  deployedAskCapital: number;
  totalSpreadDrag: number;
  unrealizedPnl: number;
  realizedPnl: number;
  closedWinRatePct: number;
  invalidatedCount: number;
  markedOpen: MarkedPaperPosition[];
  closedPositions: PaperOptionPosition[];
}

function round2(val: number): number {
  return Number(val.toFixed(2));
}

export function estimateOptionBidFromSpot(
  pos: PaperOptionPosition,
  currentSpot: number,
): number {
  const approxDelta = pos.optionType === 'CE' ? 0.5 : -0.5;
  const est = pos.entryBid + approxDelta * (currentSpot - pos.entrySpot);
  return round2(Math.max(0.05, est));
}

export function summarizePaperPortfolio(
  positions: PaperOptionPosition[],
  spotBySymbol: Record<string, number>,
): PaperPortfolioSummary {
  const openRaw = positions
    .filter((p) => p.status === 'OPEN')
    .sort((a, b) => b.openedAt - a.openedAt);
  const closedPositions = positions
    .filter((p) => p.status === 'CLOSED')
    .sort((a, b) => (b.closedAt ?? b.openedAt) - (a.closedAt ?? a.openedAt));

  const markedOpen = openRaw.map((pos) => {
    const liveSpot = spotBySymbol[pos.symbol] ?? pos.entrySpot;
    const estBid = estimateOptionBidFromSpot(pos, liveSpot);
    return markPaperOptionPosition(pos, estBid, liveSpot);
  });

  const deployedAskCapital = round2(
    openRaw.reduce((sum, p) => sum + p.entryAsk * p.quantity, 0),
  );
  const totalSpreadDrag = round2(
    positions.reduce((sum, p) => sum + p.entrySpreadCost, 0),
  );
  const unrealizedPnl = round2(
    markedOpen.reduce((sum, m) => sum + m.unrealizedPnl, 0),
  );
  const realizedPnl = round2(
    closedPositions.reduce((sum, p) => sum + (p.realizedPnl ?? 0), 0),
  );
  const closedWins = closedPositions.filter((p) => (p.realizedPnl ?? 0) > 0).length;
  const closedWinRatePct =
    closedPositions.length > 0
      ? round2((closedWins / closedPositions.length) * 100)
      : 0;
  const invalidatedCount = markedOpen.filter((m) => m.underlyingInvalidated).length;

  return {
    openCount: openRaw.length,
    closedCount: closedPositions.length,
    deployedAskCapital,
    totalSpreadDrag,
    unrealizedPnl,
    realizedPnl,
    closedWinRatePct,
    invalidatedCount,
    markedOpen,
    closedPositions,
  };
}

function escapeCsvCell(raw: string): string {
  const safeText = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  if (safeText.includes(',') || safeText.includes('"') || safeText.includes('\n')) {
    return `"${safeText.replace(/"/g, '""')}"`;
  }
  return safeText;
}

export function exportPaperPositionsToCsv(
  positions: PaperOptionPosition[],
): string {
  const header = [
    'id',
    'status',
    'symbol',
    'contract',
    'type',
    'strike',
    'expiry',
    'lots',
    'qty',
    'entry_ask',
    'entry_bid',
    'exit_bid',
    'spread_cost_inr',
    'realized_pnl_inr',
    'entry_spot',
    'stock_invalidation',
    'opened_at_iso',
    'closed_at_iso',
    'close_reason',
  ].join(',');

  const lines = positions.map((p) => {
    const cells = [
      escapeCsvCell(p.id),
      p.status,
      escapeCsvCell(p.symbol),
      escapeCsvCell(p.contractSymbol),
      p.optionType,
      String(p.strike),
      p.expiry,
      String(p.lots),
      String(p.quantity),
      p.entryAsk.toFixed(2),
      p.entryBid.toFixed(2),
      p.exitBid !== undefined ? p.exitBid.toFixed(2) : '',
      p.entrySpreadCost.toFixed(2),
      p.realizedPnl !== undefined ? p.realizedPnl.toFixed(2) : '',
      p.entrySpot.toFixed(2),
      p.stockInvalidation.toFixed(2),
      new Date(p.openedAt).toISOString(),
      p.closedAt ? new Date(p.closedAt).toISOString() : '',
      escapeCsvCell(p.closeReason ?? ''),
    ];
    return cells.join(',');
  });

  return [header, ...lines].join('\n');
}

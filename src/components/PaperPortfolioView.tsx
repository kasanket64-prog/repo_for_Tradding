'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Download,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import type { PublicUser } from '@/lib/db/repositories';
import {
  exportPaperPositionsToCsv,
  summarizePaperPortfolio,
} from '@/lib/options/journal';
import {
  closePaperOptionTrade,
  loadPaperPositions,
  savePaperPositions,
} from '@/lib/options/paper-trader';
import type { PaperOptionPosition } from '@/lib/options/types';
import type { BoardRow } from '@/lib/smc/types';

interface PaperPortfolioViewProps {
  user: PublicUser | null;
  rows: BoardRow[];
  onSelectSymbol: (symbol: string) => void;
  onOpenAuthModal: () => void;
}

function formatInr(val: number): string {
  return `₹${val.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function PaperPortfolioView({
  user,
  rows,
  onSelectSymbol,
  onOpenAuthModal,
}: PaperPortfolioViewProps) {
  const [positions, setPositions] = useState<PaperOptionPosition[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPositions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (user) {
        const res = await fetch('/api/paper-trades', { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as {
            authenticated?: boolean;
            positions?: PaperOptionPosition[];
          };
          if (data.authenticated && Array.isArray(data.positions)) {
            setPositions(data.positions);
            return;
          }
        }
      }
      setPositions(loadPaperPositions());
    } catch {
      setPositions(loadPaperPositions());
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadPositions();
  }, [loadPositions]);

  const spotBySymbol = useMemo(() => {
    const map: Record<string, number> = {};
    for (const r of rows) {
      map[r.symbol] = r.ltp;
    }
    return map;
  }, [rows]);

  const summary = useMemo(
    () => summarizePaperPortfolio(positions, spotBySymbol),
    [positions, spotBySymbol],
  );

  const handleClosePosition = async (
    positionId: string,
    exitBid: number,
    reason: string,
  ) => {
    setError(null);
    if (user) {
      const res = await fetch('/api/paper-trades', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: positionId, exitBid, closeReason: reason }),
      });
      if (res.ok) {
        const data = (await res.json()) as { position?: PaperOptionPosition };
        if (data.position) {
          setPositions((prev) =>
            prev.map((p) => (p.id === positionId ? data.position! : p)),
          );
          return;
        }
      }
      setError('Failed to close position in database');
      return;
    }

    const updated = positions.map((p) =>
      p.id === positionId && p.status === 'OPEN'
        ? closePaperOptionTrade(p, exitBid, reason)
        : p,
    );
    setPositions(updated);
    savePaperPositions(updated);
  };

  const handleExportCsv = () => {
    const csv = exportPaperPositionsToCsv(positions);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateTag = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `orderblock-paper-journal-${dateTag}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/15 text-emerald-400">
              <Briefcase className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-sans text-sm font-bold text-[var(--ob-text)]">
                  Global Paper Options Portfolio &amp; Trade Journal
                </h1>
                {user ? (
                  <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-400">
                    DB SYNCED
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenAuthModal}
                    className="rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300 hover:bg-amber-500/20"
                  >
                    LOCAL GUEST · Sign in to sync
                  </button>
                )}
              </div>
              <p className="text-xs text-[var(--ob-text-muted)]">
                Consolidated Ask-fill entries, spread friction, live spot invalidation tracking, and CSV audit export across all 200 F&amp;O stocks
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={positions.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/50 bg-cyan-500/15 px-3 py-1.5 font-mono text-xs font-bold text-cyan-300 transition hover:bg-cyan-500/25 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export Journal CSV</span>
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 font-mono text-xs text-rose-400">
            {error}
          </div>
        )}
      </div>

      {/* 6 KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-2.5 font-mono sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)] p-3">
          <div className="text-[10px] uppercase text-[var(--ob-text-subtle)]">
            Open Positions
          </div>
          <div className="mt-1 text-base font-extrabold tabular-nums text-[var(--ob-text)]">
            {summary.openCount}
          </div>
          <div className="text-[10px] text-[var(--ob-text-muted)]">
            {summary.invalidatedCount > 0
              ? `${summary.invalidatedCount} stock invalidated`
              : 'All setups active'}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)] p-3">
          <div className="text-[10px] uppercase text-[var(--ob-text-subtle)]">
            Deployed Ask Capital
          </div>
          <div className="mt-1 text-base font-extrabold tabular-nums text-cyan-300">
            {formatInr(summary.deployedAskCapital)}
          </div>
          <div className="text-[10px] text-[var(--ob-text-muted)]">
            Open premium cost
          </div>
        </div>

        <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)] p-3">
          <div className="text-[10px] uppercase text-[var(--ob-text-subtle)]">
            Total Spread Drag
          </div>
          <div className="mt-1 text-base font-extrabold tabular-nums text-amber-300">
            -{formatInr(summary.totalSpreadDrag)}
          </div>
          <div className="text-[10px] text-[var(--ob-text-muted)]">
            Bid/Ask entry cost
          </div>
        </div>

        <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)] p-3">
          <div className="text-[10px] uppercase text-[var(--ob-text-subtle)]">
            Unrealized P&amp;L (Est.)
          </div>
          <div
            className={`mt-1 text-base font-extrabold tabular-nums ${
              summary.unrealizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {summary.unrealizedPnl >= 0 ? '+' : ''}
            {formatInr(summary.unrealizedPnl)}
          </div>
          <div className="text-[10px] text-[var(--ob-text-muted)]">
            Delta-marked to Bid
          </div>
        </div>

        <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)] p-3">
          <div className="text-[10px] uppercase text-[var(--ob-text-subtle)]">
            Realized P&amp;L
          </div>
          <div
            className={`mt-1 text-base font-extrabold tabular-nums ${
              summary.realizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {summary.realizedPnl >= 0 ? '+' : ''}
            {formatInr(summary.realizedPnl)}
          </div>
          <div className="text-[10px] text-[var(--ob-text-muted)]">
            {summary.closedCount} settled trades
          </div>
        </div>

        <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)] p-3">
          <div className="text-[10px] uppercase text-[var(--ob-text-subtle)]">
            Closed Win Rate
          </div>
          <div className="mt-1 text-base font-extrabold tabular-nums text-[var(--ob-text)]">
            {summary.closedWinRatePct.toFixed(1)}%
          </div>
          <div className="text-[10px] text-[var(--ob-text-muted)]">
            Ask-entry vs Bid-exit
          </div>
        </div>
      </div>

      {/* Open Paper Positions Table */}
      <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)]">
        <div className="flex items-center justify-between border-b border-[var(--ob-border)] px-4 py-2.5 font-mono text-xs font-bold text-[var(--ob-text)]">
          <span className="inline-flex items-center gap-1.5">
            <TrendingUp className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            <span>Open Paper Option Positions ({summary.openCount})</span>
          </span>
          {loading && <span className="text-[10px] text-[var(--ob-text-subtle)]">Syncing...</span>}
        </div>

        <div className="max-h-72 overflow-auto">
          {summary.markedOpen.length === 0 ? (
            <div className="px-4 py-6 text-center font-mono text-xs text-[var(--ob-text-subtle)]">
              No open paper option positions. Open any stock card -&gt; Options &amp; Paper Trade to place a paper entry.
            </div>
          ) : (
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="border-b border-[var(--ob-border)] bg-[var(--ob-card)] text-[10px] uppercase text-[var(--ob-text-subtle)]">
                <tr>
                  <th className="px-3 py-1.5">Contract</th>
                  <th className="px-3 py-1.5">Stock Spot</th>
                  <th className="px-3 py-1.5">Lots (Qty)</th>
                  <th className="px-3 py-1.5">Entry (Ask)</th>
                  <th className="px-3 py-1.5">Est. Mark (Bid)</th>
                  <th className="px-3 py-1.5">Spread Drag</th>
                  <th className="px-3 py-1.5">Setup State</th>
                  <th className="px-3 py-1.5 text-right">Est. P&amp;L</th>
                  <th className="px-3 py-1.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ob-border)]/40">
                {summary.markedOpen.map((m) => {
                  const p = m.position;
                  const liveSpot = spotBySymbol[p.symbol] ?? p.entrySpot;
                  return (
                    <tr key={p.id} className="hover:bg-[var(--ob-card)]">
                      <td className="px-3 py-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectSymbol(p.symbol)}
                          className="font-bold text-cyan-300 hover:underline"
                        >
                          {p.contractSymbol}
                        </button>
                      </td>
                      <td className="px-3 py-1.5 tabular-nums text-[var(--ob-text)]">
                        ₹{liveSpot.toFixed(2)}
                      </td>
                      <td className="px-3 py-1.5 tabular-nums text-[var(--ob-text-muted)]">
                        {p.lots} ({p.quantity})
                      </td>
                      <td className="px-3 py-1.5 tabular-nums">₹{p.entryAsk.toFixed(2)}</td>
                      <td className="px-3 py-1.5 tabular-nums text-emerald-400">
                        ₹{m.markBid.toFixed(2)}
                      </td>
                      <td className="px-3 py-1.5 tabular-nums text-amber-300">
                        -{formatInr(p.entrySpreadCost)}
                      </td>
                      <td className="px-3 py-1.5">
                        {m.underlyingInvalidated ? (
                          <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-1.5 py-0.5 text-[9.5px] font-bold text-rose-400">
                            <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                            STOCK INVALIDATED
                          </span>
                        ) : (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-400">
                            ACTIVE (Inv ₹{p.stockInvalidation.toFixed(1)})
                          </span>
                        )}
                      </td>
                      <td
                        className={`px-3 py-1.5 text-right font-bold tabular-nums ${
                          m.unrealizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {m.unrealizedPnl >= 0 ? '+' : ''}
                        {formatInr(m.unrealizedPnl)} ({m.unrealizedPnlPct.toFixed(1)}%)
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            void handleClosePosition(
                              p.id,
                              m.markBid,
                              m.underlyingInvalidated
                                ? 'Closed from Portfolio on stock invalidation'
                                : 'Closed from Portfolio @ Est. Bid',
                            )
                          }
                          className="rounded border border-rose-500/50 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-300 hover:bg-rose-500/25"
                        >
                          Paper Sell @ Bid
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Closed Settled Journal Table */}
      <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)]">
        <div className="border-b border-[var(--ob-border)] px-4 py-2.5 font-mono text-xs font-bold text-[var(--ob-text)]">
          Settled Paper Trades ({summary.closedCount})
        </div>
        <div className="max-h-64 overflow-auto">
          {summary.closedPositions.length === 0 ? (
            <div className="px-4 py-5 text-center font-mono text-xs text-[var(--ob-text-subtle)]">
              No settled trades yet.
            </div>
          ) : (
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="border-b border-[var(--ob-border)] bg-[var(--ob-card)] text-[10px] uppercase text-[var(--ob-text-subtle)]">
                <tr>
                  <th className="px-3 py-1.5">Contract</th>
                  <th className="px-3 py-1.5">Qty</th>
                  <th className="px-3 py-1.5">Entry (Ask)</th>
                  <th className="px-3 py-1.5">Exit (Bid)</th>
                  <th className="px-3 py-1.5">Spread Drag</th>
                  <th className="px-3 py-1.5">Close Reason</th>
                  <th className="px-3 py-1.5 text-right">Realized P&amp;L</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ob-border)]/40">
                {summary.closedPositions.map((p) => (
                  <tr key={p.id}>
                    <td className="px-3 py-1.5 font-bold text-[var(--ob-text-muted)]">
                      {p.contractSymbol}
                    </td>
                    <td className="px-3 py-1.5 tabular-nums text-[var(--ob-text-subtle)]">
                      {p.lots} ({p.quantity})
                    </td>
                    <td className="px-3 py-1.5 tabular-nums">₹{p.entryAsk.toFixed(2)}</td>
                    <td className="px-3 py-1.5 tabular-nums">
                      ₹{(p.exitBid ?? p.entryBid).toFixed(2)}
                    </td>
                    <td className="px-3 py-1.5 tabular-nums text-amber-300">
                      -{formatInr(p.entrySpreadCost)}
                    </td>
                    <td className="px-3 py-1.5 text-[10px] text-[var(--ob-text-subtle)]">
                      {p.closeReason ?? 'Settled'}
                    </td>
                    <td
                      className={`px-3 py-1.5 text-right font-bold tabular-nums ${
                        (p.realizedPnl ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {(p.realizedPnl ?? 0) >= 0 ? '+' : ''}
                      {formatInr(p.realizedPnl ?? 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

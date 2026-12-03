'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, RefreshCw, ShieldAlert } from 'lucide-react';
import type { PublicUser } from '@/lib/db/repositories';
import {
  closePaperOptionTrade,
  loadPaperPositions,
  markPaperOptionPosition,
  openPaperOptionTrade,
  savePaperPositions,
} from '@/lib/options/paper-trader';
import type {
  OptionChainResponse,
  OptionLeg,
  PaperOptionPosition,
} from '@/lib/options/types';
import type { BoardRow, Timeframe } from '@/lib/smc/types';

interface OptionsChainTabProps {
  symbol: string;
  timeframe: Timeframe;
  row: BoardRow;
  scanCount: number;
  user?: PublicUser | null;
  onOpenAuthModal?: () => void;
}

function formatInr(value: number): string {
  return `₹${value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function OptionsChainTab({
  symbol,
  timeframe,
  row,
  scanCount,
  user = null,
  onOpenAuthModal,
}: OptionsChainTabProps) {
  const [chain, setChain] = useState<OptionChainResponse | null>(null);
  const [selectedExpiry, setSelectedExpiry] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedKey, setSelectedKey] = useState<string>('');
  const [lots, setLots] = useState<number>(1);
  const [positions, setPositions] = useState<PaperOptionPosition[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    if (user) {
      fetch('/api/paper-trades', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { authenticated?: boolean; positions?: PaperOptionPosition[] } | null) => {
          if (!cancelled && data?.positions) {
            setPositions(data.positions);
            setHydrated(true);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setPositions(loadPaperPositions());
            setHydrated(true);
          }
        });
    } else {
      setPositions(loadPaperPositions());
      setHydrated(true);
    }
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    if (hydrated && !user) {
      savePaperPositions(positions);
    }
  }, [positions, hydrated, user]);

  // Reset chain & expiry whenever symbol changes so stale data never appears
  useEffect(() => {
    setChain(null);
    setSelectedExpiry('');
    setSelectedKey('');
    setError(null);
  }, [symbol]);

  const fetchChain = useCallback(
    async (targetSymbol: string, tf: Timeframe, expiry?: string) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const reqId = ++reqIdRef.current;

      setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams({ timeframe: tf });
        if (expiry) params.set('expiry', expiry);
        const res = await fetch(
          `/api/options/${encodeURIComponent(targetSymbol)}?${params.toString()}`,
          { cache: 'no-store', signal: controller.signal },
        );
        if (!res.ok) {
          throw new Error(`Option chain unavailable (${res.status})`);
        }
        const json = (await res.json()) as OptionChainResponse;
        if (
          !controller.signal.aborted &&
          reqId === reqIdRef.current &&
          json.symbol === targetSymbol
        ) {
          setChain(json);
          if (!expiry) {
            setSelectedExpiry(json.selectedExpiry.date);
          }
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (!controller.signal.aborted && reqId === reqIdRef.current) {
          setError(err instanceof Error ? err.message : 'Failed to load option chain');
        }
      } finally {
        if (!controller.signal.aborted && reqId === reqIdRef.current) {
          setLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    void fetchChain(symbol, timeframe, selectedExpiry || undefined);
    return () => {
      abortRef.current?.abort();
    };
  }, [symbol, timeframe, selectedExpiry, scanCount, fetchChain]);

  // Default to ATM Call for bullish setup or ATM Put for bearish setup
  const selectedLeg: OptionLeg | null = useMemo(() => {
    if (!chain || chain.rows.length === 0) return null;
    if (selectedKey) {
      for (const r of chain.rows) {
        if (r.call.contractSymbol === selectedKey) return r.call;
        if (r.put.contractSymbol === selectedKey) return r.put;
      }
    }
    const atmRow = chain.rows.find((r) => r.isAtm) ?? chain.rows[Math.floor(chain.rows.length / 2)];
    return row.direction === 'bullish' ? atmRow.call : atmRow.put;
  }, [chain, selectedKey, row.direction]);

  const handlePaperBuy = async () => {
    if (!chain || !selectedLeg) return;
    if (user) {
      const res = await fetch('/api/paper-trades', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol,
          leg: selectedLeg,
          lots,
          lotSize: chain.lotSize,
          entrySpot: chain.spotPrice,
          stockInvalidation: row.invalidationPrice,
          stockTarget: row.targetPrice,
          stockSetupDirection: row.direction,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { position?: PaperOptionPosition };
        if (data.position) {
          setPositions((prev) => [data.position!, ...prev]);
          return;
        }
      }
      setError('Could not save paper option trade to account ledger');
      return;
    }

    const pos = openPaperOptionTrade({
      symbol,
      leg: selectedLeg,
      lots,
      lotSize: chain.lotSize,
      entrySpot: chain.spotPrice,
      stockInvalidation: row.invalidationPrice,
      stockTarget: row.targetPrice,
      stockSetupDirection: row.direction,
    });
    setPositions((prev) => [pos, ...prev]);
  };

  const handlePaperSell = async (
    positionId: string,
    exitBid: number,
    reason?: string,
  ) => {
    if (user) {
      const res = await fetch('/api/paper-trades', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: positionId,
          exitBid,
          closeReason: reason,
        }),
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
      setError('Could not settle paper option trade on account ledger');
      return;
    }

    setPositions((prev) =>
      prev.map((p) =>
        p.id === positionId && p.status === 'OPEN'
          ? closePaperOptionTrade(p, exitBid, reason)
          : p,
      ),
    );
  };

  const getCurrentBidForPosition = useCallback(
    (pos: PaperOptionPosition): number => {
      if (chain && pos.symbol === chain.symbol && pos.expiry === chain.selectedExpiry.date) {
        const matchRow = chain.rows.find((r) => r.strike === pos.strike);
        if (matchRow) {
          return pos.optionType === 'CE' ? matchRow.call.bid : matchRow.put.bid;
        }
      }
      return pos.entryBid;
    },
    [chain],
  );

  const openPositions = useMemo(() => {
    const allOpen = positions.filter((p) => p.status === 'OPEN');
    return allOpen.sort((a, b) => {
      if (a.symbol === symbol && b.symbol !== symbol) return -1;
      if (b.symbol === symbol && a.symbol !== symbol) return 1;
      return b.openedAt - a.openedAt;
    });
  }, [positions, symbol]);

  const closedPositions = useMemo(
    () => positions.filter((p) => p.status === 'CLOSED').slice(0, 10),
    [positions],
  );

  const markedOpen = useMemo(
    () =>
      openPositions.map((pos) => {
        const bid = getCurrentBidForPosition(pos);
        const currentSpot = pos.symbol === symbol ? row.ltp : pos.entrySpot;
        return markPaperOptionPosition(pos, bid, currentSpot);
      }),
    [openPositions, getCurrentBidForPosition, symbol, row.ltp],
  );

  const totalUnrealized = markedOpen.reduce((sum, m) => sum + m.unrealizedPnl, 0);
  const totalRealized = positions
    .filter((p) => p.status === 'CLOSED')
    .reduce((sum, p) => sum + (p.realizedPnl ?? 0), 0);

  const quoteTimeLabel = chain
    ? new Date(chain.quoteTimestamp).toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      })
    : '--:--:--';

  const isBullSetup = row.direction === 'bullish';

  return (
    <div className="space-y-3">
      {/* Top Option Chain Source & Expiry Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-card)] px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${
              chain?.sourceMode === 'broker'
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
            }`}
          >
            {chain?.sourceMode === 'broker'
              ? `LIVE · ${chain.sourceName}`
              : 'SIMULATION · OPTION CHAIN'}
          </span>
          <span className="font-mono text-[11px] tabular-nums text-[var(--ob-text-muted)]">
            Quote {quoteTimeLabel} IST
          </span>
          {chain && (
            <span className="font-mono text-[11px] tabular-nums text-[var(--ob-text-subtle)]">
              Step ₹{chain.strikeStep} · ATM ₹{chain.atmStrike}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {chain?.expiries.map((exp) => {
            const active = exp.date === chain.selectedExpiry.date;
            return (
              <button
                key={exp.date}
                type="button"
                onClick={() => setSelectedExpiry(exp.date)}
                aria-pressed={active}
                className={`rounded border px-2 py-1 font-mono text-[10px] font-semibold transition ${
                  active
                    ? 'border-cyan-500/50 bg-cyan-500/20 text-cyan-300'
                    : 'border-[var(--ob-border)] bg-[var(--ob-panel)] text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]'
                }`}
              >
                {exp.label} ({exp.dte}d)
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => void fetchChain(symbol, timeframe, selectedExpiry || undefined)}
            disabled={loading}
            aria-label="Refresh option chain quotes"
            className="inline-flex items-center gap-1 rounded border border-[var(--ob-border)] bg-[var(--ob-panel)] px-2 py-1 font-mono text-[10px] text-[var(--ob-text)] hover:border-cyan-500/40 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3 w-3 text-cyan-400 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 font-mono text-xs text-rose-400">
          {error}
        </div>
      )}

      {/* Stock Setup Levels vs Selected Option Contract (Clear Separation) */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Underlying Stock Setup Card */}
        <div className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-card)] p-3 lg:col-span-5">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ob-text-muted)]">
              Underlying Stock Setup ({symbol})
            </span>
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                isBullSetup
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : 'bg-rose-500/15 text-rose-400'
              }`}
            >
              {row.direction} → {isBullSetup ? 'Watch CE' : 'Watch PE'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 font-mono text-xs">
            <div className="rounded border border-[var(--ob-border)] bg-[var(--ob-panel)] px-2.5 py-1.5">
              <div className="text-[9px] uppercase text-[var(--ob-text-subtle)]">
                STOCK SPOT
              </div>
              <div className="mt-0.5 font-bold tabular-nums text-[var(--ob-text)]">
                {formatInr(row.ltp)}
              </div>
            </div>

            <div className="rounded border border-[var(--ob-border)] bg-[var(--ob-panel)] px-2.5 py-1.5">
              <div className="text-[9px] uppercase text-[var(--ob-text-subtle)]">
                STOCK OB ZONE
              </div>
              <div
                className={`mt-0.5 text-[11px] font-bold tabular-nums ${
                  isBullSetup ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {row.primaryOb
                  ? `${row.primaryOb.bottom.toFixed(1)}–${row.primaryOb.top.toFixed(1)}`
                  : 'No OB'}
              </div>
            </div>

            <div className="rounded border border-[var(--ob-border)] bg-[var(--ob-panel)] px-2.5 py-1.5">
              <div className="text-[9px] uppercase text-[var(--ob-text-subtle)]">
                STOCK INVALIDATION
              </div>
              <div className="mt-0.5 font-bold tabular-nums text-rose-400">
                {formatInr(row.invalidationPrice)}
              </div>
            </div>

            <div className="rounded border border-[var(--ob-border)] bg-[var(--ob-panel)] px-2.5 py-1.5">
              <div className="text-[9px] uppercase text-[var(--ob-text-subtle)]">
                STOCK TARGET
              </div>
              <div className="mt-0.5 font-bold tabular-nums text-emerald-400">
                {formatInr(row.targetPrice)}
              </div>
            </div>
          </div>
        </div>

        {/* Selected Option Contract & Paper Trade Ticket */}
        <div className="rounded-lg border border-cyan-500/30 bg-[var(--ob-card)] p-3 lg:col-span-7">
          {!selectedLeg || !chain ? (
            <div className="flex h-full min-h-[120px] items-center justify-center font-mono text-xs text-[var(--ob-text-muted)]">
              Loading option contract quotes...
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-extrabold text-[var(--ob-text)]">
                    {selectedLeg.contractSymbol}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                      selectedLeg.spreadQuality === 'tight'
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : selectedLeg.spreadQuality === 'moderate'
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-rose-500/15 text-rose-400'
                    }`}
                  >
                    {selectedLeg.spreadQuality} spread ({selectedLeg.spreadPct.toFixed(2)}%)
                  </span>
                </div>

                <span className="font-mono text-[11px] tabular-nums text-[var(--ob-text-muted)]">
                  Lot {chain.lotSize} · 1-Lot Ask Cost{' '}
                  <strong className="text-[var(--ob-text)]">
                    {formatInr(selectedLeg.ask * chain.lotSize)}
                  </strong>
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 font-mono text-[11px] sm:grid-cols-6">
                <div className="rounded border border-[var(--ob-border)] bg-[var(--ob-panel)] px-2 py-1">
                  <div className="text-[9px] text-[var(--ob-text-subtle)]">BID</div>
                  <div className="font-bold tabular-nums text-emerald-400">
                    ₹{selectedLeg.bid.toFixed(2)}
                  </div>
                </div>
                <div className="rounded border border-[var(--ob-border)] bg-[var(--ob-panel)] px-2 py-1">
                  <div className="text-[9px] text-[var(--ob-text-subtle)]">ASK</div>
                  <div className="font-bold tabular-nums text-rose-400">
                    ₹{selectedLeg.ask.toFixed(2)}
                  </div>
                </div>
                <div className="rounded border border-[var(--ob-border)] bg-[var(--ob-panel)] px-2 py-1">
                  <div className="text-[9px] text-[var(--ob-text-subtle)]">IV</div>
                  <div className="font-bold tabular-nums text-[var(--ob-text)]">
                    {selectedLeg.greeks.ivPct.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded border border-[var(--ob-border)] bg-[var(--ob-panel)] px-2 py-1">
                  <div className="text-[9px] text-[var(--ob-text-subtle)]">DELTA</div>
                  <div className="font-bold tabular-nums text-cyan-300">
                    {selectedLeg.greeks.delta.toFixed(2)}
                  </div>
                </div>
                <div className="rounded border border-[var(--ob-border)] bg-[var(--ob-panel)] px-2 py-1">
                  <div className="text-[9px] text-[var(--ob-text-subtle)]">THETA/D</div>
                  <div className="font-bold tabular-nums text-amber-300">
                    {selectedLeg.greeks.theta.toFixed(2)}
                  </div>
                </div>
                <div className="rounded border border-[var(--ob-border)] bg-[var(--ob-panel)] px-2 py-1">
                  <div className="text-[9px] text-[var(--ob-text-subtle)]">OI</div>
                  <div className="font-bold tabular-nums text-[var(--ob-text)]">
                    {(selectedLeg.openInterest / 1000).toFixed(1)}K
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-2 font-mono text-xs">
                  <label htmlFor="paper-lots-input" className="text-[11px] text-[var(--ob-text-muted)]">
                    Lots:
                  </label>
                  <select
                    id="paper-lots-input"
                    value={lots}
                    onChange={(e) => setLots(Number(e.target.value))}
                    className="rounded border border-[var(--ob-border)] bg-[var(--ob-panel)] px-2 py-1 text-xs text-[var(--ob-text)]"
                  >
                    {[1, 2, 3, 5, 10].map((n) => (
                      <option key={n} value={n}>
                        {n} ({n * chain.lotSize} qty)
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => void handlePaperBuy()}
                  className="rounded-lg border border-emerald-500/50 bg-emerald-500/20 px-3.5 py-1.5 font-mono text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/30"
                >
                  Paper Buy @ Ask ₹{selectedLeg.ask.toFixed(2)}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Explicit Theta / IV & Bid-Ask Spread Warning */}
      <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
        <span>
          Time decay (Theta) and implied volatility (IV) shifts can reduce an option&apos;s premium even if the stock moves in your expected direction. Paper trades fill <strong>Buy @ Ask</strong> and <strong>Exit @ Bid</strong> so wide spreads show immediate cost friction.
        </span>
      </div>

      {/* Interactive Option Chain Table (CE | Strike | PE) */}
      <div className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-card)]">
        <div className="flex items-center justify-between border-b border-[var(--ob-border)] px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider text-[var(--ob-text-subtle)]">
          <span className="text-emerald-400">Calls (CE) — Click to select</span>
          <span>Strike</span>
          <span className="text-rose-400">Puts (PE) — Click to select</span>
        </div>

        <div className="max-h-64 overflow-auto">
          <table className="w-full border-collapse text-right font-mono text-[10.5px] tabular-nums">
            <thead className="sticky top-0 z-10 border-b border-[var(--ob-border)] bg-[var(--ob-panel)] text-[9.5px] uppercase text-[var(--ob-text-subtle)]">
              <tr>
                <th className="px-1.5 py-1.5">OI</th>
                <th className="px-1.5 py-1.5 hidden sm:table-cell">Vol</th>
                <th className="px-1.5 py-1.5 hidden md:table-cell">IV%</th>
                <th className="px-1.5 py-1.5 hidden md:table-cell">Δ</th>
                <th className="px-1.5 py-1.5">Bid</th>
                <th className="px-1.5 py-1.5">Ask</th>
                <th className="px-1.5 py-1.5">Spr%</th>
                <th className="border-x border-[var(--ob-border)] bg-[var(--ob-card)] px-2.5 py-1.5 text-center text-[var(--ob-text)]">
                  Strike
                </th>
                <th className="px-1.5 py-1.5">Bid</th>
                <th className="px-1.5 py-1.5">Ask</th>
                <th className="px-1.5 py-1.5">Spr%</th>
                <th className="px-1.5 py-1.5 hidden md:table-cell">Δ</th>
                <th className="px-1.5 py-1.5 hidden md:table-cell">IV%</th>
                <th className="px-1.5 py-1.5 hidden sm:table-cell">Vol</th>
                <th className="px-1.5 py-1.5">OI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ob-border)]/40">
              {!chain ? (
                <tr>
                  <td colSpan={15} className="px-3 py-8 text-center text-xs text-[var(--ob-text-muted)]">
                    Loading Calls &amp; Puts...
                  </td>
                </tr>
              ) : (
                chain.rows.map((r) => {
                  const ceSelected = selectedLeg?.contractSymbol === r.call.contractSymbol;
                  const peSelected = selectedLeg?.contractSymbol === r.put.contractSymbol;
                  const ceWide = r.call.spreadQuality === 'wide';
                  const peWide = r.put.spreadQuality === 'wide';

                  return (
                    <tr
                      key={r.strike}
                      className={r.isAtm ? 'bg-cyan-500/5' : ''}
                    >
                      {/* Call cells */}
                      <td
                        onClick={() => setSelectedKey(r.call.contractSymbol)}
                        className={`cursor-pointer px-1.5 py-1.5 text-[var(--ob-text-muted)] ${
                          ceSelected ? 'bg-emerald-500/20' : 'hover:bg-emerald-500/10'
                        }`}
                      >
                        {(r.call.openInterest / 1000).toFixed(1)}K
                      </td>
                      <td
                        onClick={() => setSelectedKey(r.call.contractSymbol)}
                        className={`hidden cursor-pointer px-1.5 py-1.5 text-[var(--ob-text-subtle)] sm:table-cell ${
                          ceSelected ? 'bg-emerald-500/20' : 'hover:bg-emerald-500/10'
                        }`}
                      >
                        {(r.call.volume / 1000).toFixed(1)}K
                      </td>
                      <td
                        onClick={() => setSelectedKey(r.call.contractSymbol)}
                        className={`hidden cursor-pointer px-1.5 py-1.5 text-[var(--ob-text-muted)] md:table-cell ${
                          ceSelected ? 'bg-emerald-500/20' : 'hover:bg-emerald-500/10'
                        }`}
                      >
                        {r.call.greeks.ivPct.toFixed(1)}
                      </td>
                      <td
                        onClick={() => setSelectedKey(r.call.contractSymbol)}
                        className={`hidden cursor-pointer px-1.5 py-1.5 text-cyan-300 md:table-cell ${
                          ceSelected ? 'bg-emerald-500/20' : 'hover:bg-emerald-500/10'
                        }`}
                      >
                        {r.call.greeks.delta.toFixed(2)}
                      </td>
                      <td
                        onClick={() => setSelectedKey(r.call.contractSymbol)}
                        className={`cursor-pointer px-1.5 py-1.5 font-semibold text-emerald-400 ${
                          ceSelected ? 'bg-emerald-500/20' : 'hover:bg-emerald-500/10'
                        }`}
                      >
                        {r.call.bid.toFixed(2)}
                      </td>
                      <td
                        onClick={() => setSelectedKey(r.call.contractSymbol)}
                        className={`cursor-pointer px-1.5 py-1.5 font-semibold text-[var(--ob-text)] ${
                          ceSelected ? 'bg-emerald-500/20' : 'hover:bg-emerald-500/10'
                        }`}
                      >
                        {r.call.ask.toFixed(2)}
                      </td>
                      <td
                        onClick={() => setSelectedKey(r.call.contractSymbol)}
                        className={`cursor-pointer px-1.5 py-1.5 ${
                          ceWide ? 'font-bold text-amber-400' : 'text-[var(--ob-text-subtle)]'
                        } ${ceSelected ? 'bg-emerald-500/20' : 'hover:bg-emerald-500/10'}`}
                      >
                        {r.call.spreadPct.toFixed(1)}%
                      </td>

                      {/* Strike Column */}
                      <td className="border-x border-[var(--ob-border)] bg-[var(--ob-panel)] px-2.5 py-1.5 text-center font-bold text-[var(--ob-text)]">
                        <span>{r.strike}</span>
                        {r.isAtm && (
                          <span className="ml-1 rounded bg-cyan-500/20 px-1 py-0.2 text-[8.5px] text-cyan-300">
                            ATM
                          </span>
                        )}
                      </td>

                      {/* Put cells */}
                      <td
                        onClick={() => setSelectedKey(r.put.contractSymbol)}
                        className={`cursor-pointer px-1.5 py-1.5 font-semibold text-emerald-400 ${
                          peSelected ? 'bg-rose-500/20' : 'hover:bg-rose-500/10'
                        }`}
                      >
                        {r.put.bid.toFixed(2)}
                      </td>
                      <td
                        onClick={() => setSelectedKey(r.put.contractSymbol)}
                        className={`cursor-pointer px-1.5 py-1.5 font-semibold text-[var(--ob-text)] ${
                          peSelected ? 'bg-rose-500/20' : 'hover:bg-rose-500/10'
                        }`}
                      >
                        {r.put.ask.toFixed(2)}
                      </td>
                      <td
                        onClick={() => setSelectedKey(r.put.contractSymbol)}
                        className={`cursor-pointer px-1.5 py-1.5 ${
                          peWide ? 'font-bold text-amber-400' : 'text-[var(--ob-text-subtle)]'
                        } ${peSelected ? 'bg-rose-500/20' : 'hover:bg-rose-500/10'}`}
                      >
                        {r.put.spreadPct.toFixed(1)}%
                      </td>
                      <td
                        onClick={() => setSelectedKey(r.put.contractSymbol)}
                        className={`hidden cursor-pointer px-1.5 py-1.5 text-cyan-300 md:table-cell ${
                          peSelected ? 'bg-rose-500/20' : 'hover:bg-rose-500/10'
                        }`}
                      >
                        {r.put.greeks.delta.toFixed(2)}
                      </td>
                      <td
                        onClick={() => setSelectedKey(r.put.contractSymbol)}
                        className={`hidden cursor-pointer px-1.5 py-1.5 text-[var(--ob-text-muted)] md:table-cell ${
                          peSelected ? 'bg-rose-500/20' : 'hover:bg-rose-500/10'
                        }`}
                      >
                        {r.put.greeks.ivPct.toFixed(1)}
                      </td>
                      <td
                        onClick={() => setSelectedKey(r.put.contractSymbol)}
                        className={`hidden cursor-pointer px-1.5 py-1.5 text-[var(--ob-text-subtle)] sm:table-cell ${
                          peSelected ? 'bg-rose-500/20' : 'hover:bg-rose-500/10'
                        }`}
                      >
                        {(r.put.volume / 1000).toFixed(1)}K
                      </td>
                      <td
                        onClick={() => setSelectedKey(r.put.contractSymbol)}
                        className={`cursor-pointer px-1.5 py-1.5 text-[var(--ob-text-muted)] ${
                          peSelected ? 'bg-rose-500/20' : 'hover:bg-rose-500/10'
                        }`}
                      >
                        {(r.put.openInterest / 1000).toFixed(1)}K
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bid / Ask Paper Trade Ledger */}
      <div className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-card)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ob-border)] px-3 py-2 font-mono text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold uppercase tracking-wider text-[var(--ob-text)]">
              Paper Trade Ledger (Bid/Ask Fills)
            </span>
            {user ? (
              <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[9.5px] font-bold text-emerald-400">
                DB SYNCED
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuthModal?.()}
                className="rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-300 hover:bg-amber-500/20"
              >
                LOCAL GUEST · Sign in to sync
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 tabular-nums">
            <span className="text-[var(--ob-text-muted)]">
              Open: <strong className="text-[var(--ob-text)]">{markedOpen.length}</strong>
            </span>
            <span className="text-[var(--ob-text-muted)]">
              Unrealized:{' '}
              <strong className={totalUnrealized >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                {totalUnrealized >= 0 ? '+' : ''}
                {formatInr(totalUnrealized)}
              </strong>
            </span>
            <span className="text-[var(--ob-text-muted)]">
              Realized:{' '}
              <strong className={totalRealized >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                {totalRealized >= 0 ? '+' : ''}
                {formatInr(totalRealized)}
              </strong>
            </span>
          </div>
        </div>

        <div className="max-h-48 overflow-auto">
          {markedOpen.length === 0 && closedPositions.length === 0 ? (
            <div className="px-3 py-5 text-center font-mono text-xs text-[var(--ob-text-subtle)]">
              No paper option trades yet. Click any Call/Put strike above and press &quot;Paper Buy @ Ask&quot;.
            </div>
          ) : (
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="border-b border-[var(--ob-border)] bg-[var(--ob-panel)] text-[9.5px] uppercase text-[var(--ob-text-subtle)]">
                <tr>
                  <th className="px-2.5 py-1.5">Contract</th>
                  <th className="px-2.5 py-1.5">Lots</th>
                  <th className="px-2.5 py-1.5">Entry (Ask)</th>
                  <th className="px-2.5 py-1.5">Mark / Exit (Bid)</th>
                  <th className="px-2.5 py-1.5">Spread Drag</th>
                  <th className="px-2.5 py-1.5">Stock Setup</th>
                  <th className="px-2.5 py-1.5 text-right">P&amp;L</th>
                  <th className="px-2.5 py-1.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ob-border)]/40">
                {markedOpen.map((m) => {
                  const pos = m.position;
                  return (
                    <tr key={pos.id} className="bg-cyan-500/5">
                      <td className="px-2.5 py-1.5 font-bold text-[var(--ob-text)]">
                        {pos.contractSymbol}
                      </td>
                      <td className="px-2.5 py-1.5 tabular-nums text-[var(--ob-text-muted)]">
                        {pos.lots} ({pos.quantity})
                      </td>
                      <td className="px-2.5 py-1.5 tabular-nums text-[var(--ob-text)]">
                        ₹{pos.entryAsk.toFixed(2)}
                      </td>
                      <td className="px-2.5 py-1.5 tabular-nums text-emerald-400">
                        ₹{m.markBid.toFixed(2)}
                      </td>
                      <td className="px-2.5 py-1.5 tabular-nums text-amber-300">
                        -{formatInr(pos.entrySpreadCost)}
                      </td>
                      <td className="px-2.5 py-1.5">
                        {m.underlyingInvalidated ? (
                          <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-bold text-rose-400">
                            <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                            STOCK INVALIDATED (&lt;₹{pos.stockInvalidation.toFixed(1)})
                          </span>
                        ) : (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-400">
                            ACTIVE (SL ₹{pos.stockInvalidation.toFixed(1)})
                          </span>
                        )}
                      </td>
                      <td
                        className={`px-2.5 py-1.5 text-right font-bold tabular-nums ${
                          m.unrealizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {m.unrealizedPnl >= 0 ? '+' : ''}
                        {formatInr(m.unrealizedPnl)} ({m.unrealizedPnlPct.toFixed(1)}%)
                      </td>
                      <td className="px-2.5 py-1.5 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            void handlePaperSell(
                              pos.id,
                              m.markBid,
                              m.underlyingInvalidated
                                ? 'Closed on stock invalidation @ Bid'
                                : 'Manual exit @ Bid',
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

                {closedPositions.map((pos) => (
                  <tr key={pos.id} className="opacity-80">
                    <td className="px-2.5 py-1.5 text-[var(--ob-text-muted)]">
                      {pos.contractSymbol}
                    </td>
                    <td className="px-2.5 py-1.5 tabular-nums text-[var(--ob-text-subtle)]">
                      {pos.lots} ({pos.quantity})
                    </td>
                    <td className="px-2.5 py-1.5 tabular-nums text-[var(--ob-text-muted)]">
                      ₹{pos.entryAsk.toFixed(2)}
                    </td>
                    <td className="px-2.5 py-1.5 tabular-nums text-[var(--ob-text-muted)]">
                      ₹{(pos.exitBid ?? pos.entryBid).toFixed(2)}
                    </td>
                    <td className="px-2.5 py-1.5 tabular-nums text-[var(--ob-text-subtle)]">
                      -{formatInr(pos.entrySpreadCost)}
                    </td>
                    <td className="px-2.5 py-1.5 text-[10px] text-[var(--ob-text-subtle)]">
                      CLOSED
                    </td>
                    <td
                      className={`px-2.5 py-1.5 text-right font-bold tabular-nums ${
                        (pos.realizedPnl ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {(pos.realizedPnl ?? 0) >= 0 ? '+' : ''}
                      {formatInr(pos.realizedPnl ?? 0)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right text-[10px] text-[var(--ob-text-subtle)]">
                      Settled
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

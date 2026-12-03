'use client';

import { useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Crosshair } from 'lucide-react';
import type { BoardRow, BoardStats, SectorSummary } from '@/lib/smc/types';

interface MarketXRayProps {
  rows: BoardRow[];
  stats: BoardStats;
  sectors: SectorSummary[];
  onSelectSectorAndGoTiles: (sector: string) => void;
  onSelectSymbol: (symbol: string) => void;
}

export function MarketXRay({
  rows,
  stats,
  sectors,
  onSelectSectorAndGoTiles,
  onSelectSymbol,
}: MarketXRayProps) {
  const [hoveredRow, setHoveredRow] = useState<BoardRow | null>(null);

  const sortedByChange = [...sectors].sort(
    (a, b) => b.avgChangePct - a.avgChangePct,
  );
  const leadingSector = sortedByChange[0] ?? null;
  const laggingSector = sortedByChange[sortedByChange.length - 1] ?? null;

  const total = Math.max(1, stats.totalStocks);
  const bullPct = Math.round((stats.bullishCount / total) * 100);
  const bearPct = 100 - bullPct;

  // Scatter map bounds
  const changes = rows.map((r) => r.changePct);
  const maxAbsChg = Math.max(2.5, ...changes.map((c) => Math.abs(c)));
  const svgW = 680;
  const svgH = 380;
  const padX = 48;
  const padY = 34;
  const plotW = svgW - padX * 2;
  const plotH = svgH - padY * 2;

  const mapX = (chg: number) =>
    padX + ((chg + maxAbsChg) / (2 * maxAbsChg)) * plotW;
  const mapY = (score: number) =>
    padY + (1 - Math.max(0, Math.min(100, score)) / 100) * plotH;

  return (
    <div className="space-y-4">
      {/* Top Breadth & Leading/Lagging Banner */}
      <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)] p-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {/* Lagging Sector */}
          <div className="rounded-lg border border-rose-500/30 bg-[var(--ob-bear-bg)] px-3.5 py-2.5">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-rose-400">
              Lagging Sector
            </div>
            {laggingSector ? (
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-base font-bold text-[var(--ob-text)]">
                  {laggingSector.sector}
                </span>
                <span className="font-mono text-sm font-bold tabular-nums text-rose-400">
                  {laggingSector.avgChangePct >= 0 ? '+' : ''}
                  {laggingSector.avgChangePct.toFixed(2)}%
                </span>
              </div>
            ) : null}
          </div>

          {/* Center Market Breadth Pulse */}
          <div className="flex flex-col justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-card)] px-4 py-2.5">
            <div className="mb-2 flex items-center justify-between font-mono text-xs font-bold tabular-nums">
              <span className="flex items-center gap-1 text-emerald-400">
                <ArrowUpRight className="h-3.5 w-3.5" />
                BULLISH {stats.bullishCount} ({bullPct}%)
              </span>
              <span className="flex items-center gap-1 text-rose-400">
                BEARISH {stats.bearishCount} ({bearPct}%)
                <ArrowDownRight className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-800/70">
              <div
                className="bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-300"
                style={{ width: `${bullPct}%` }}
              />
              <div
                className="bg-gradient-to-r from-orange-500 to-rose-500 transition-all duration-300"
                style={{ width: `${bearPct}%` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-[var(--ob-text-subtle)]">
              <span>{stats.activeRetests} Active OB Retests</span>
              <span>{stats.reclaimedSweeps} Fresh Sweeps</span>
              <span>{stats.highConvictionCount} A+ Setups</span>
            </div>
          </div>

          {/* Leading Sector */}
          <div className="rounded-lg border border-emerald-500/30 bg-[var(--ob-bull-bg)] px-3.5 py-2.5">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
              Leading Sector
            </div>
            {leadingSector ? (
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-base font-bold text-[var(--ob-text)]">
                  {leadingSector.sector}
                </span>
                <span className="font-mono text-sm font-bold tabular-nums text-emerald-400">
                  {leadingSector.avgChangePct >= 0 ? '+' : ''}
                  {leadingSector.avgChangePct.toFixed(2)}%
                </span>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Main 2-Column X-Ray Grid */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left: Sector Strength Ladder */}
        <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)] p-4 xl:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[var(--ob-text)]">
                Sector Strength Ladder
              </h3>
              <p className="text-[11px] text-[var(--ob-text-subtle)]">
                Click any sector to filter Order Block Tiles
              </p>
            </div>
            <span className="font-mono text-[11px] text-[var(--ob-text-muted)]">
              {sectors.length} NSE Sectors
            </span>
          </div>

          <div className="space-y-2">
            {sortedByChange.map((sec) => {
              const bullDom = sec.bullishCount >= sec.bearishCount;
              const filledSegments = Math.max(
                1,
                Math.min(10, Math.round(sec.avgStrength / 10)),
              );
              const chgPos = sec.avgChangePct >= 0;

              return (
                <button
                  key={sec.sector}
                  type="button"
                  onClick={() => onSelectSectorAndGoTiles(sec.sector)}
                  className="flex w-full items-center justify-between gap-3 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-card)] px-3 py-2 text-left transition hover:border-cyan-500/50"
                >
                  <div className="min-w-[110px]">
                    <div className="font-mono text-xs font-bold text-[var(--ob-text)]">
                      {sec.sector}
                    </div>
                    <div className="font-mono text-[10px] text-[var(--ob-text-subtle)]">
                      {sec.bullishCount}B / {sec.bearishCount}S · {sec.retestCount} Retest
                    </div>
                  </div>

                  {/* 10-segment block meter */}
                  <div className="flex flex-1 items-center gap-1">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((seg) => (
                      <span
                        key={seg}
                        className={`h-2.5 flex-1 rounded-sm ${
                          seg <= filledSegments
                            ? bullDom
                              ? 'bg-emerald-400/90'
                              : 'bg-rose-400/90'
                            : 'bg-slate-700/35'
                        }`}
                      />
                    ))}
                  </div>

                  <div className="w-20 text-right font-mono">
                    <div
                      className={`text-xs font-bold tabular-nums ${
                        chgPos ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {chgPos ? '+' : ''}
                      {sec.avgChangePct.toFixed(2)}%
                    </div>
                    <div className="text-[10px] tabular-nums text-[var(--ob-text-subtle)]">
                      Score {sec.avgStrength}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: 200-Stock SMC Conviction vs Momentum Scatter Map */}
        <div className="flex flex-col rounded-xl border border-[var(--ob-border)] bg-[var(--ob-panel)] p-4 xl:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Crosshair className="h-4 w-4 text-cyan-400" />
              <div>
                <h3 className="text-sm font-bold text-[var(--ob-text)]">
                  200-Stock Institutional Distribution Map
                </h3>
                <p className="text-[11px] text-[var(--ob-text-subtle)]">
                  Separating choppy noise from high-conviction Bullish &amp; Bearish outliers
                </p>
              </div>
            </div>

            {hoveredRow ? (
              <div className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 font-mono text-[11px] text-[var(--ob-text)]">
                <span className="font-bold">{hoveredRow.symbol}</span> · Score{' '}
                {hoveredRow.strengthScore} · {hoveredRow.changePct >= 0 ? '+' : ''}
                {hoveredRow.changePct.toFixed(2)}%
              </div>
            ) : (
              <div className="flex items-center gap-3 font-mono text-[10px]">
                <span className="flex items-center gap-1 text-emerald-400">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  Strong Bullish
                </span>
                <span className="flex items-center gap-1 text-rose-400">
                  <span className="h-2 w-2 rounded-full bg-rose-400" />
                  Strong Bearish
                </span>
                <span className="flex items-center gap-1 text-slate-400">
                  <span className="h-2 w-2 rounded-full bg-slate-500" />
                  Choppy
                </span>
              </div>
            )}
          </div>

          <div className="flex-1 overflow-hidden rounded-lg border border-[var(--ob-border)] bg-[var(--ob-bg)] p-2">
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="h-full w-full"
              role="img"
              aria-label="200 F&O Stock Conviction vs Intraday Momentum Scatter Map"
            >
              {/* Grid lines */}
              {[25, 50, 75, 90].map((scoreTick) => {
                const y = mapY(scoreTick);
                return (
                  <g key={scoreTick}>
                    <line
                      x1={padX}
                      y1={y}
                      x2={svgW - padX}
                      y2={y}
                      stroke="rgba(148,163,184,0.12)"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={padX - 8}
                      y={y + 3}
                      textAnchor="end"
                      fill="#64748b"
                      fontSize="10"
                      fontFamily="monospace"
                    >
                      {scoreTick}
                    </text>
                  </g>
                );
              })}

              {/* Center 0% Momentum vertical axis */}
              <line
                x1={mapX(0)}
                y1={padY}
                x2={mapX(0)}
                y2={svgH - padY}
                stroke="rgba(148,163,184,0.2)"
              />

              {/* Highlighted Choppy Center Zone */}
              <rect
                x={mapX(-1.2)}
                y={mapY(65)}
                width={mapX(1.2) - mapX(-1.2)}
                height={mapY(0) - mapY(65)}
                rx="8"
                fill="rgba(100,116,139,0.06)"
                stroke="rgba(148,163,184,0.2)"
                strokeDasharray="4 4"
              />
              <text
                x={mapX(0)}
                y={mapY(32)}
                textAnchor="middle"
                fill="#64748b"
                fontSize="11"
                fontFamily="monospace"
              >
                Choppy / Low Conviction
              </text>

              {/* Axis captions */}
              <text
                x={padX}
                y={svgH - 8}
                fill="#f43f5e"
                fontSize="10"
                fontFamily="monospace"
              >
                ← Downside ({(-maxAbsChg).toFixed(1)}%)
              </text>
              <text
                x={svgW - padX}
                y={svgH - 8}
                textAnchor="end"
                fill="#10b981"
                fontSize="10"
                fontFamily="monospace"
              >
                Upside (+{maxAbsChg.toFixed(1)}%) →
              </text>

              {/* Plot all 200 F&O points */}
              {rows.map((r) => {
                const cx = mapX(r.changePct);
                const cy = mapY(r.strengthScore);
                const isStrong = r.strengthScore >= 75;
                const isBull = r.direction === 'bullish';
                const fill = !isStrong
                  ? 'rgba(100, 116, 139, 0.5)'
                  : isBull
                    ? '#10b981'
                    : '#f43f5e';
                const radius = isStrong ? 5.5 : 3.2;

                return (
                  <g
                    key={r.symbol}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredRow(r)}
                    onMouseLeave={() => setHoveredRow(null)}
                    onClick={() => onSelectSymbol(r.symbol)}
                  >
                    {isStrong && (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={10}
                        fill={
                          isBull
                            ? 'rgba(16, 185, 129, 0.16)'
                            : 'rgba(244, 63, 94, 0.16)'
                        }
                      />
                    )}
                    <circle cx={cx} cy={cy} r={radius} fill={fill} />
                  </g>
                );
              })}

              {/* Labels on Top 6 Strongest setups */}
              {rows
                .filter((r) => r.strengthScore >= 85)
                .slice(0, 8)
                .map((r) => {
                  const cx = mapX(r.changePct);
                  const cy = mapY(r.strengthScore);
                  return (
                    <text
                      key={`lbl-${r.symbol}`}
                      x={cx}
                      y={cy - 9}
                      textAnchor="middle"
                      fill={r.direction === 'bullish' ? '#6ee7b7' : '#fda4af'}
                      fontSize="9.5"
                      fontWeight="bold"
                      fontFamily="monospace"
                      className="pointer-events-none"
                    >
                      {r.symbol}
                    </text>
                  );
                })}
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
}

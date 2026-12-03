'use client';

import type { BoardStats, SectorSummary } from '@/lib/smc/types';

interface StatsBarProps {
  stats: BoardStats | null;
  sectors: SectorSummary[];
  selectedSector: string;
  onSelectSector: (sector: string) => void;
}

export function StatsBar({
  stats,
  sectors,
  selectedSector,
  onSelectSector,
}: StatsBarProps) {
  const total = stats?.totalStocks || 200;
  const bull = stats?.bullishCount ?? 0;
  const bear = stats?.bearishCount ?? 0;
  const bullPct = total > 0 ? Math.round((bull / total) * 100) : 50;
  const bearPct = 100 - bullPct;

  return (
    <section className="border-b border-[#1c2536] bg-[#090d16]/70">
      <div className="mx-auto flex max-w-[1920px] flex-col gap-2.5 px-4 py-2.5">
        {/* Top row: Breadth + KPIs */}
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-5">
          {/* Market Breadth */}
          <div className="col-span-2 rounded border border-[#1c2536] bg-[#0d121c] px-3 py-2">
            <div className="mb-1.5 flex items-center justify-between text-[11px]">
              <span className="font-medium uppercase tracking-wider text-slate-400">
                F&amp;O OB Breadth
              </span>
              <div className="flex items-center gap-2 font-mono tabular-nums">
                <span className="text-emerald-400">
                  {bull} Bull ({bullPct}%)
                </span>
                <span className="text-slate-600">/</span>
                <span className="text-rose-400">
                  {bear} Bear ({bearPct}%)
                </span>
              </div>
            </div>
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#151d2d]">
              <div
                className="bg-emerald-500 transition-all duration-300"
                style={{ width: `${bullPct}%` }}
              />
              <div
                className="bg-rose-500 transition-all duration-300"
                style={{ width: `${bearPct}%` }}
              />
            </div>
          </div>

          <div className="rounded border border-[#1c2536] bg-[#0d121c] px-3 py-2">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Active OB Retests
            </div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="font-mono text-lg font-bold tabular-nums text-cyan-300">
                {stats?.activeRetests ?? 0}
              </span>
              <span className="text-[11px] text-slate-500">in zone now</span>
            </div>
          </div>

          <div className="rounded border border-[#1c2536] bg-[#0d121c] px-3 py-2">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Reclaimed Sweeps
            </div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="font-mono text-lg font-bold tabular-nums text-amber-300">
                {stats?.reclaimedSweeps ?? 0}
              </span>
              <span className="text-[11px] text-slate-500">EQH/EQL/PD</span>
            </div>
          </div>

          <div className="rounded border border-[#1c2536] bg-[#0d121c] px-3 py-2">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              A+ Setups (&ge;75)
            </div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="font-mono text-lg font-bold tabular-nums text-emerald-300">
                {stats?.highConvictionCount ?? 0}
              </span>
              <span className="text-[11px] text-slate-500">
                of {total} contracts
              </span>
            </div>
          </div>
        </div>

        {/* Bottom row: Sector Strength Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => onSelectSector('ALL')}
            className={`shrink-0 rounded border px-2.5 py-1 font-mono text-[11px] transition ${
              selectedSector === 'ALL'
                ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                : 'border-[#1c2536] bg-[#0d121c] text-slate-400 hover:text-slate-200'
            }`}
          >
            All Sectors ({total})
          </button>

          {sectors.map((sec) => {
            const active = selectedSector === sec.sector;
            const bullDominant = sec.bullishCount >= sec.bearishCount;
            return (
              <button
                key={sec.sector}
                type="button"
                onClick={() =>
                  onSelectSector(active ? 'ALL' : sec.sector)
                }
                className={`inline-flex shrink-0 items-center gap-1.5 rounded border px-2.5 py-1 font-mono text-[11px] transition ${
                  active
                    ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                    : 'border-[#1c2536] bg-[#0d121c] text-slate-300 hover:border-slate-600'
                }`}
              >
                <span>{sec.sector}</span>
                <span
                  className={`tabular-nums ${
                    bullDominant ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {sec.avgStrength}
                </span>
                {sec.retestCount > 0 && (
                  <span className="rounded bg-cyan-500/15 px-1 text-[10px] text-cyan-300">
                    {sec.retestCount}R
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

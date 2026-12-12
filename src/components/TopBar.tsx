'use client';

import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Briefcase,
  Cable,
  FlaskConical,
  LayoutGrid,
  Moon,
  Pause,
  Play,
  Settings2,
  StepForward,
  Sun,
  Table2,
  Upload,
  UserCheck,
} from 'lucide-react';
import type { PublicUser } from '@/lib/db/repositories';
import { getFeedStatus } from '@/lib/market/feed-status';
import type { NseSessionStatus } from '@/lib/market/nse-hours';
import type { ScanMeta, Timeframe } from '@/lib/smc/types';

export type DashboardTab =
  | 'tiles'
  | 'board'
  | 'xray'
  | 'table'
  | 'backtest'
  | 'alerts'
  | 'portfolio';

interface TopBarProps {
  activeTab: DashboardTab;
  onTabChange: (tab: DashboardTab) => void;
  timeframe: Timeframe;
  onTimeframeChange: (tf: Timeframe) => void;
  scanMeta: ScanMeta | null;
  sseConnected: boolean;
  isStepping: boolean;
  theme: 'dark' | 'light';
  user?: PublicUser | null;
  nseSession?: NseSessionStatus | null;
  onToggleTheme: () => void;
  onStepBar: () => void;
  onToggleCadence: () => void;
  onOpenCsvModal: () => void;
  onOpenSettingsModal: () => void;
  onOpenBrokerModal: () => void;
  onOpenAuthModal?: () => void;
  onToggleFeedMode?: () => void;
}

const TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1h'];

const NAV_TABS: Array<{ id: DashboardTab; label: string; icon: typeof LayoutGrid }> = [
  { id: 'tiles', label: 'OB Tiles', icon: LayoutGrid },
  { id: 'board', label: 'Strength Board', icon: Activity },
  { id: 'xray', label: 'Market X-Ray', icon: BarChart3 },
  { id: 'table', label: 'All 200', icon: Table2 },
  { id: 'backtest', label: 'Backtest Lab', icon: FlaskConical },
  { id: 'alerts', label: 'Alerts', icon: Bell },
  { id: 'portfolio', label: 'Portfolio', icon: Briefcase },
];

export function TopBar({
  activeTab,
  onTabChange,
  timeframe,
  onTimeframeChange,
  scanMeta,
  sseConnected,
  isStepping,
  theme,
  user = null,
  nseSession = null,
  onToggleTheme,
  onStepBar,
  onToggleCadence,
  onOpenCsvModal,
  onOpenSettingsModal,
  onOpenBrokerModal,
  onOpenAuthModal,
  onToggleFeedMode,
}: TopBarProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);

  const status = getFeedStatus(scanMeta, sseConnected, nowMs);
  const isPaused = status.state === 'paused';

  const sourceChipCls =
    status.state === 'disconnected' || status.state === 'stale'
      ? 'border-rose-500/40 bg-rose-500/10 text-rose-400'
      : status.isSimulated
        ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
        : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400';

  const dotCls =
    status.state === 'connected'
      ? status.isSimulated
        ? 'animate-pulse bg-amber-400'
        : 'animate-pulse bg-emerald-400'
      : status.state === 'paused'
        ? 'bg-slate-400'
        : 'bg-rose-400';

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--ob-border)] bg-[var(--ob-bg)]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1920px] flex-wrap items-center justify-between gap-2.5 px-4 py-2.5">
        {/* Left: Emblem + Brand + Primary View Tabs */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-8 w-8 flex-col items-start justify-center gap-[3px] rounded-lg border border-[var(--ob-border)] bg-[var(--ob-panel)] px-1.5"
              aria-hidden="true"
            >
              <span className="h-[3px] w-4 rounded-full bg-emerald-400" />
              <span className="h-[3px] w-3 rounded-full bg-emerald-500/80" />
              <span className="h-[3px] w-4 rounded-full bg-rose-500" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-sans text-sm font-extrabold tracking-tight text-[var(--ob-text)]">
                  OrderBlock
                </span>
                <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-400">
                  NSE F&amp;O
                </span>
              </div>
              <p className="text-[10px] text-[var(--ob-text-subtle)]">
                Order Blocks &amp; Liquidity Scanner
              </p>
            </div>
          </div>

          <div className="hidden h-7 w-px bg-[var(--ob-border)] lg:block" />

          {/* Main Dashboard View Switcher */}
          <nav
            className="flex flex-wrap items-center gap-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-panel)] p-0.5"
            aria-label="Dashboard views"
          >
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'border border-emerald-500/40 bg-gradient-to-r from-emerald-500/20 to-cyan-500/20 text-emerald-400'
                      : 'border border-transparent text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right: Persistent Data-Source Pill, Timeframe, Refresh & Theme */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Persistent Data-Source & Health Status Badge (always visible across viewports) */}
          <div
            className="flex items-center gap-2 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-panel)] px-2.5 py-1 font-mono text-[11px]"
            role="status"
            aria-label={`Data source ${status.sourceBadge}, status ${status.stateLabel}, last updated ${status.lastUpdatedLabel} IST`}
          >
            <span
              className={`inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 text-[10px] font-bold ${sourceChipCls}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${dotCls}`} />
              <span>{status.sourceBadge}</span>
            </span>

            <span className="font-semibold text-[var(--ob-text-muted)]">
              {status.stateLabel}
            </span>

            <span className="tabular-nums text-[var(--ob-text-subtle)]">
              {status.lastUpdatedLabel} IST
            </span>

            <span className="hidden items-center gap-1.5 text-[var(--ob-text-subtle)] xl:inline-flex">
              <span>·</span>
              <span className="tabular-nums">
                200 F&amp;O
                {typeof scanMeta?.liveCoverageCount === 'number' &&
                scanMeta.liveCoverageCount > 0
                  ? ` · ${scanMeta.liveCoverageCount}/200 live`
                  : ''}{' '}
                · {scanMeta ? `${scanMeta.lastScanMs.toFixed(1)}ms` : '--'}
              </span>
              {scanMeta && <span className="tabular-nums">#{scanMeta.scanCount}</span>}
            </span>
          </div>

          {onToggleFeedMode && (
            <button
              type="button"
              onClick={onToggleFeedMode}
              aria-pressed={!status.isSimulated}
              aria-label={
                status.isSimulated
                  ? 'Simulation feed active. Click to switch to Live NSE feed.'
                  : 'Live NSE feed active. Click to switch to Simulation feed.'
              }
              title="Toggle between Live NSE Market quotes and Simulated feed"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-xs font-semibold transition ${
                !status.isSimulated
                  ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-300 hover:border-emerald-500/40'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  !status.isSimulated ? 'animate-pulse bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              <span>{!status.isSimulated ? 'Live NSE' : 'Sim Mode'}</span>
            </button>
          )}

          {/* Timeframe Selector */}
          <div
            className="flex items-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-panel)] p-0.5"
            role="group"
            aria-label="Timeframe selector"
          >
            {TIMEFRAMES.map((tf) => {
              const active = tf === timeframe;
              return (
                <button
                  key={tf}
                  type="button"
                  onClick={() => onTimeframeChange(tf)}
                  aria-pressed={active}
                  className={`rounded-md px-2.5 py-1 font-mono text-xs font-semibold transition ${
                    active
                      ? 'border border-cyan-500/40 bg-cyan-500/20 text-cyan-300'
                      : 'border border-transparent text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]'
                  }`}
                >
                  {tf}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onStepBar}
            disabled={isStepping}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-panel)] px-2.5 py-1.5 text-xs font-medium text-[var(--ob-text)] transition hover:border-cyan-500/40 disabled:opacity-50"
            aria-label="Advance simulation by one candle and rescan"
            title="Advance simulation by 1 candle and rescan all 200 F&O contracts"
          >
            <StepForward className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
            <span>{isStepping ? 'Scanning...' : 'Step Bar'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleCadence}
            aria-label={`Scan cadence: ${status.cadenceLabel}. Click to switch.`}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-xs font-medium transition ${
              isPaused
                ? 'border-slate-500/40 bg-slate-500/10 text-slate-300'
                : status.isSimulated
                  ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
            }`}
            title="Cycle scan cadence (15s -> 60s Bar -> Paused)"
          >
            {isPaused ? (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{status.cadenceLabel}</span>
          </button>

          <button
            type="button"
            onClick={onOpenCsvModal}
            aria-label="Import OHLCV CSV"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-panel)] px-2.5 py-1.5 text-xs font-medium text-[var(--ob-text)] transition hover:border-emerald-500/40"
          >
            <Upload className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            <span className="hidden md:inline">CSV Import</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettingsModal}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-panel)] px-2 py-1.5 text-xs font-medium text-[var(--ob-text)] transition hover:border-slate-500"
            aria-label="Scanner Settings"
            title="SMC Scanner Parameters"
          >
            <Settings2 className="h-3.5 w-3.5 text-[var(--ob-text-muted)]" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onOpenBrokerModal}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-panel)] px-2 py-1.5 text-xs font-medium text-[var(--ob-text)] transition hover:border-amber-500/40"
            aria-label="Broker API Blueprints"
            title={nseSession ? `Live Feed Readiness (${nseSession.label})` : 'Connect Broker WebSocket Feeds'}
          >
            <Cable className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
          </button>

          {onOpenAuthModal && (
            <button
              type="button"
              onClick={onOpenAuthModal}
              aria-label={user ? `Manage account ${user.name}` : 'Sign in or create account'}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-xs font-semibold transition ${
                user
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-[var(--ob-border)] bg-[var(--ob-panel)] text-[var(--ob-text)] hover:border-cyan-500/40'
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{user ? user.name : 'Sign In'}</span>
            </button>
          )}

          {/* Dark / Light Theme Pill Toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-1 rounded-full border border-[var(--ob-border)] bg-[var(--ob-panel)] p-1 transition hover:border-slate-500"
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} mode`}
          >
            <span
              className={`rounded-full p-1 ${
                theme === 'light'
                  ? 'bg-amber-400/20 text-amber-500'
                  : 'text-[var(--ob-text-subtle)]'
              }`}
            >
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span
              className={`rounded-full p-1 ${
                theme === 'dark'
                  ? 'bg-emerald-500/20 text-emerald-400'
                  : 'text-[var(--ob-text-subtle)]'
              }`}
            >
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </button>
        </div>
      </div>

      {/* Slim animated refresh progress ribbon only when connected and active */}
      {status.state === 'connected' && (
        <div className="relative h-[2px] w-full overflow-hidden bg-[var(--ob-border)]/40">
          <div className="ob-refresh-bar h-full w-1/3 bg-gradient-to-r from-transparent via-emerald-400 to-cyan-400 opacity-80" />
        </div>
      )}
    </header>
  );
}

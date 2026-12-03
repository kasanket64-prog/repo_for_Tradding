'use client';

import {
  Activity,
  BarChart3,
  Cable,
  LayoutGrid,
  Moon,
  Pause,
  Play,
  Settings2,
  StepForward,
  Sun,
  Table2,
  Upload,
} from 'lucide-react';
import type { ScannerCadence, ScanMeta, Timeframe } from '@/lib/smc/types';

export type DashboardTab = 'tiles' | 'board' | 'xray' | 'table';

interface TopBarProps {
  activeTab: DashboardTab;
  onTabChange: (tab: DashboardTab) => void;
  timeframe: Timeframe;
  onTimeframeChange: (tf: Timeframe) => void;
  scanMeta: ScanMeta | null;
  sseConnected: boolean;
  isStepping: boolean;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onStepBar: () => void;
  onToggleCadence: () => void;
  onOpenCsvModal: () => void;
  onOpenSettingsModal: () => void;
  onOpenBrokerModal: () => void;
}

const TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1h'];

const NAV_TABS: Array<{ id: DashboardTab; label: string; icon: typeof LayoutGrid }> = [
  { id: 'tiles', label: 'OB Tiles', icon: LayoutGrid },
  { id: 'board', label: 'Strength Board', icon: Activity },
  { id: 'xray', label: 'Market X-Ray', icon: BarChart3 },
  { id: 'table', label: 'All 200', icon: Table2 },
];

function formatCadenceLabel(cadence: ScannerCadence): string {
  if (cadence === 'fast15s') return '15s Live';
  if (cadence === 'standard60s') return '60s Bar';
  return 'Paused';
}

export function TopBar({
  activeTab,
  onTabChange,
  timeframe,
  onTimeframeChange,
  scanMeta,
  sseConnected,
  isStepping,
  theme,
  onToggleTheme,
  onStepBar,
  onToggleCadence,
  onOpenCsvModal,
  onOpenSettingsModal,
  onOpenBrokerModal,
}: TopBarProps) {
  const cadence = scanMeta?.cadence ?? 'fast15s';
  const isPaused = cadence === 'paused';

  const istTime = scanMeta
    ? new Date(scanMeta.lastUpdatedAt).toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : '--:--';

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--ob-border)] bg-[var(--ob-bg)]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1920px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        {/* Left: Emblem + Brand + Primary View Tabs */}
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2.5">
            {/* Original 3-bar emerald/crimson OB emblem */}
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
                Live Order Blocks &amp; Liquidity
              </p>
            </div>
          </div>

          <div className="hidden h-7 w-px bg-[var(--ob-border)] lg:block" />

          {/* Main Dashboard View Switcher */}
          <nav
            className="flex items-center gap-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-panel)] p-0.5"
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
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-gradient-to-r from-emerald-500/20 to-cyan-500/20 text-emerald-400 border border-emerald-500/40'
                      : 'border border-transparent text-[var(--ob-text-muted)] hover:text-[var(--ob-text)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right: Live Telemetry, Timeframe, Utilities & Theme */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Live Telemetry Pill */}
          <div className="hidden items-center gap-2 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-panel)] px-2.5 py-1 font-mono text-[11px] xl:flex">
            <span className="flex items-center gap-1.5">
              <span
                className={`h-2 w-2 rounded-full ${
                  sseConnected && !isPaused
                    ? 'animate-pulse bg-emerald-400'
                    : isPaused
                      ? 'bg-amber-400'
                      : 'bg-slate-500'
                }`}
              />
              <span className="font-semibold text-emerald-400">
                {sseConnected ? 'LIVE' : 'POLL'}
              </span>
              <span className="tabular-nums text-[var(--ob-text-muted)]">
                {istTime}
              </span>
            </span>
            <span className="text-[var(--ob-border)]">•</span>
            <span className="tabular-nums text-[var(--ob-text-muted)]">
              200 F&amp;O · {scanMeta ? `${scanMeta.lastScanMs.toFixed(1)}ms` : '--'}
            </span>
            {scanMeta && (
              <span className="tabular-nums text-[var(--ob-text-subtle)]">
                #{scanMeta.scanCount}
              </span>
            )}
          </div>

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
            title="Advance simulation by 1 candle and rescan all 200 F&O contracts"
          >
            <StepForward className="h-3.5 w-3.5 text-cyan-400" />
            <span>{isStepping ? 'Scanning...' : 'Step Bar'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleCadence}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-xs font-medium transition ${
              isPaused
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-400'
                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
            }`}
            title="Cycle live cadence (15s Live -> 60s Bar -> Paused)"
          >
            {isPaused ? (
              <Play className="h-3.5 w-3.5" />
            ) : (
              <Pause className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">{formatCadenceLabel(cadence)}</span>
          </button>

          <button
            type="button"
            onClick={onOpenCsvModal}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-panel)] px-2.5 py-1.5 text-xs font-medium text-[var(--ob-text)] transition hover:border-emerald-500/40"
          >
            <Upload className="h-3.5 w-3.5 text-emerald-400" />
            <span className="hidden md:inline">CSV Import</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettingsModal}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-panel)] px-2 py-1.5 text-xs font-medium text-[var(--ob-text)] transition hover:border-slate-500"
            aria-label="Scanner Settings"
            title="SMC Scanner Parameters"
          >
            <Settings2 className="h-3.5 w-3.5 text-[var(--ob-text-muted)]" />
          </button>

          <button
            type="button"
            onClick={onOpenBrokerModal}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-panel)] px-2 py-1.5 text-xs font-medium text-[var(--ob-text)] transition hover:border-amber-500/40"
            aria-label="Broker API Blueprints"
            title="Connect Broker WebSocket Feeds"
          >
            <Cable className="h-3.5 w-3.5 text-amber-400" />
          </button>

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
              <Sun className="h-3.5 w-3.5" />
            </span>
            <span
              className={`rounded-full p-1 ${
                theme === 'dark'
                  ? 'bg-emerald-500/20 text-emerald-400'
                  : 'text-[var(--ob-text-subtle)]'
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
            </span>
          </button>
        </div>
      </div>

      {/* Slim animated live-refresh progress ribbon */}
      {!isPaused && (
        <div className="relative h-[2px] w-full overflow-hidden bg-[var(--ob-border)]/40">
          <div className="ob-refresh-bar h-full w-1/3 bg-gradient-to-r from-transparent via-emerald-400 to-cyan-400 opacity-80" />
        </div>
      )}
    </header>
  );
}

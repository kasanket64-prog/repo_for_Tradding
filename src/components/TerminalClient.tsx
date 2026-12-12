'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PublicUser, WatchlistItem } from '@/lib/db/repositories';
import type { NseSessionStatus } from '@/lib/market/nse-hours';
import {
  DEFAULT_SCANNER_CONFIG,
  type BoardResponse,
  type Direction,
  type ScannerCadence,
  type ScannerConfig,
  type SymbolDetailResponse,
  type Timeframe,
} from '@/lib/smc/types';
import { AlertsCenter } from './AlertsCenter';
import { AlertsRail } from './AlertsRail';
import { AuthModal } from './AuthModal';
import { BacktestLab } from './BacktestLab';
import { BrokerModal } from './BrokerModal';
import { ComplianceFooter } from './ComplianceFooter';
import { CsvImportModal } from './CsvImportModal';
import { DualStrengthBoard } from './DualStrengthBoard';
import { MarketXRay } from './MarketXRay';
import { ObTileGrid, type TileSignalFilter } from './ObTileGrid';
import { PaperPortfolioView } from './PaperPortfolioView';
import { SettingsModal } from './SettingsModal';
import { StockDetailModal } from './StockDetailModal';
import {
  StrengthBoard,
  type SignalFilter,
  type SortField,
} from './StrengthBoard';
import { TopBar, type DashboardTab } from './TopBar';

interface TerminalClientProps {
  initialBoard: BoardResponse;
  initialDetail?: SymbolDetailResponse | null;
}

export function TerminalClient({
  initialBoard,
  initialDetail = null,
}: TerminalClientProps) {
  const [board, setBoard] = useState<BoardResponse>(initialBoard);
  const [timeframe, setTimeframe] = useState<Timeframe>(initialBoard.timeframe);
  const [activeTab, setActiveTab] = useState<DashboardTab>('tiles');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const [selectedSymbol, setSelectedSymbol] = useState<string>(
    initialDetail?.meta.symbol ?? initialBoard.rows[0]?.symbol ?? 'HDFCBANK',
  );
  // Start detail as null until a symbol modal opens so stale data never flashes
  const [detail, setDetail] = useState<SymbolDetailResponse | null>(null);
  const [detailModalOpen, setDetailModalOpen] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [directionFilter, setDirectionFilter] = useState<'all' | Direction>('all');
  const [tileSignalFilter, setTileSignalFilter] = useState<TileSignalFilter>('all');
  const [tableSignalFilter, setTableSignalFilter] = useState<SignalFilter>('all');
  const [selectedSector, setSelectedSector] = useState<string>('ALL');
  const [tileLimit, setTileLimit] = useState<number>(12);
  const [sortBy, setSortBy] = useState<SortField>('strength');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // UI & Modal states
  const [sseConnected, setSseConnected] = useState(false);
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [isStepping, setIsStepping] = useState(false);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [brokerModalOpen, setBrokerModalOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // SaaS User, Watchlist & NSE Session State
  const [user, setUser] = useState<PublicUser | null>(null);
  const [watchlistItems, setWatchlistItems] = useState<WatchlistItem[]>([]);
  const [watchlistOnly, setWatchlistOnly] = useState(false);
  const [nseSession, setNseSession] = useState<NseSessionStatus | null>(null);

  // Race-safe detail request tracking
  const detailAbortRef = useRef<AbortController | null>(null);
  const detailReqIdRef = useRef(0);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const loadWatchlist = useCallback(async () => {
    try {
      const res = await fetch('/api/watchlist', { cache: 'no-store' });
      if (res.ok) {
        const json = (await res.json()) as {
          authenticated?: boolean;
          items?: WatchlistItem[];
        };
        setWatchlistItems(json.authenticated && Array.isArray(json.items) ? json.items : []);
      }
    } catch {
      // Ignore transient watchlist error
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { user?: PublicUser | null } | null) => {
        if (!cancelled && data) {
          setUser(data.user ?? null);
          if (data.user) {
            void loadWatchlist();
          }
        }
      })
      .catch(() => {
        // Ignore guest session fetch error
      });

    fetch('/api/market-status', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { nseSession?: NseSessionStatus } | null) => {
        if (!cancelled && data?.nseSession) {
          setNseSession(data.nseSession);
        }
      })
      .catch(() => {
        // Ignore market status error
      });

    return () => {
      cancelled = true;
    };
  }, [loadWatchlist]);

  const fetchBoard = useCallback(async (tf: Timeframe) => {
    setLoadingBoard(true);
    try {
      const res = await fetch(`/api/board?timeframe=${tf}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const json = (await res.json()) as BoardResponse;
        setBoard(json);
      }
    } finally {
      setLoadingBoard(false);
    }
  }, []);

  const fetchDetail = useCallback(
    async (
      sym: string,
      tf: Timeframe,
      options?: { silent?: boolean; forceRefresh?: boolean },
    ) => {
      detailAbortRef.current?.abort();
      const controller = new AbortController();
      detailAbortRef.current = controller;
      const reqId = ++detailReqIdRef.current;

      if (!options?.silent) {
        setLoadingDetail(true);
      }
      try {
        const suffix = options?.forceRefresh ? '&refresh=1' : '';
        const res = await fetch(
          `/api/symbol/${encodeURIComponent(sym)}?timeframe=${tf}${suffix}`,
          { cache: 'no-store', signal: controller.signal },
        );
        if (res.ok) {
          const json = (await res.json()) as SymbolDetailResponse;
          if (
            !controller.signal.aborted &&
            reqId === detailReqIdRef.current &&
            json.meta.symbol === sym
          ) {
            setDetail(json);
          }
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      } finally {
        if (
          !options?.silent &&
          !controller.signal.aborted &&
          reqId === detailReqIdRef.current
        ) {
          setLoadingDetail(false);
        }
      }
    },
    [],
  );

  // Subscribe to SSE updates for the active timeframe
  useEffect(() => {
    let closed = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    const es = new EventSource(`/api/stream?timeframe=${timeframe}`);

    const onBoardEvent = (ev: MessageEvent<string>) => {
      if (closed) return;
      try {
        const payload = JSON.parse(ev.data) as BoardResponse;
        setBoard(payload);
        setSseConnected(true);
      } catch {
        // Ignore malformed SSE event payload
      }
    };

    es.addEventListener('board', onBoardEvent as EventListener);
    es.onopen = () => {
      if (!closed) setSseConnected(true);
    };
    es.onerror = () => {
      if (!closed) {
        setSseConnected(false);
        if (!pollTimer) {
          pollTimer = setInterval(() => {
            void fetchBoard(timeframe);
          }, 15000);
        }
      }
    };

    return () => {
      closed = true;
      es.close();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [timeframe, fetchBoard]);

  // Single effect drives symbol detail fetching and aborts on close/switch
  useEffect(() => {
    if (detailModalOpen) {
      void fetchDetail(selectedSymbol, timeframe);
    } else {
      detailAbortRef.current?.abort();
    }
    return () => {
      detailAbortRef.current?.abort();
    };
  }, [selectedSymbol, timeframe, board.scanMeta.scanCount, detailModalOpen, fetchDetail]);

  // 5-second silent live chart auto-refresh while symbol modal is open
  useEffect(() => {
    if (!detailModalOpen) return;
    const id = setInterval(() => {
      void fetchDetail(selectedSymbol, timeframe, {
        silent: true,
        forceRefresh: true,
      });
    }, 5000);
    return () => clearInterval(id);
  }, [detailModalOpen, selectedSymbol, timeframe, fetchDetail]);

  const handleOpenSymbol = (symbol: string) => {
    setDetail((prev) => (prev?.meta.symbol === symbol ? prev : null));
    setSelectedSymbol(symbol);
    setDetailModalOpen(true);
  };

  const handleTimeframeChange = (tf: Timeframe) => {
    setTimeframe(tf);
    void fetchBoard(tf);
  };

  const handleStepBar = async () => {
    setIsStepping(true);
    try {
      await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'step' }),
      });
      await fetchBoard(timeframe);
    } finally {
      setIsStepping(false);
    }
  };

  const handleToggleCadence = async () => {
    const cur = board.scanMeta.cadence;
    const next: ScannerCadence =
      cur === 'fast15s'
        ? 'standard60s'
        : cur === 'standard60s'
          ? 'paused'
          : 'fast15s';

    await fetch('/api/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'config', cadence: next }),
    });
    await fetchBoard(timeframe);
  };

  const handleSaveSettings = async (
    config: ScannerConfig,
    cadence: ScannerCadence,
  ) => {
    await fetch('/api/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'config', config, cadence }),
    });
    await fetchBoard(timeframe);
  };

  const handleImportedCsv = (symbol: string, tf: Timeframe) => {
    setDetail(null);
    setTimeframe(tf);
    setSelectedSymbol(symbol);
    setSelectedSector('ALL');
    setSearch('');
    setDetailModalOpen(true);
    void fetchBoard(tf);
  };

  const handleSortChange = (field: SortField) => {
    if (sortBy === field) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(field);
      setSortDir(field === 'distance' ? 'asc' : 'desc');
    }
  };

  const filteredTableRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const factor = sortDir === 'asc' ? 1 : -1;

    return board.rows
      .filter((r) => {
        if (q) {
          const hit =
            r.symbol.toLowerCase().includes(q) ||
            r.name.toLowerCase().includes(q) ||
            r.sector.toLowerCase().includes(q);
          if (!hit) return false;
        }
        if (directionFilter !== 'all' && r.direction !== directionFilter) {
          return false;
        }
        if (selectedSector !== 'ALL' && r.sector !== selectedSector) {
          return false;
        }
        if (tableSignalFilter === 'retest' && r.primaryOb?.status !== 'retesting') {
          return false;
        }
        if (tableSignalFilter === 'sweep' && !r.recentSweep) {
          return false;
        }
        if (tableSignalFilter === 'fvg' && !r.primaryOb?.hasFvg) {
          return false;
        }
        if (tableSignalFilter === 'structure' && !r.latestBreak) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.isCustomCsv !== b.isCustomCsv) {
          return a.isCustomCsv ? -1 : 1;
        }
        if (sortBy === 'distance') {
          const da = a.primaryOb?.distancePct ?? 999;
          const db = b.primaryOb?.distancePct ?? 999;
          return (da - db) * factor;
        }
        if (sortBy === 'rvol') return (a.rvol - b.rvol) * factor;
        if (sortBy === 'change') return (a.changePct - b.changePct) * factor;
        return (a.strengthScore - b.strengthScore) * factor;
      });
  }, [
    board.rows,
    search,
    directionFilter,
    selectedSector,
    tableSignalFilter,
    sortBy,
    sortDir,
  ]);

  const selectedRank = useMemo(() => {
    const idx = board.rows.findIndex((r) => r.symbol === selectedSymbol);
    return idx >= 0 ? idx + 1 : 1;
  }, [board.rows, selectedSymbol]);

  const watchlistSet = useMemo(
    () => new Set(watchlistItems.map((i) => i.symbol)),
    [watchlistItems],
  );

  const universeSymbols = useMemo(
    () => board.rows.map((r) => r.symbol).sort(),
    [board.rows],
  );

  const handleAuthChange = (nextUser: PublicUser | null) => {
    setUser(nextUser);
    if (nextUser) {
      void loadWatchlist();
    } else {
      setWatchlistItems([]);
      setWatchlistOnly(false);
    }
  };

  const handleToggleFeedMode = async () => {
    const nextMode =
      board.scanMeta.adapterMode === 'broker' ? 'simulated' : 'live';
    await fetch('/api/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mode', mode: nextMode }),
    });
    await fetchBoard(timeframe);
    if (detailModalOpen) {
      void fetchDetail(selectedSymbol, timeframe, {
        silent: true,
        forceRefresh: nextMode === 'live',
      });
    }
  };

  const handleToggleWatchlist = async (sym: string) => {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }

    const exists = watchlistSet.has(sym);
    const res = exists
      ? await fetch(`/api/watchlist?symbol=${encodeURIComponent(sym)}`, {
          method: 'DELETE',
        })
      : await fetch('/api/watchlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ symbol: sym }),
        });

    if (res.ok) {
      const data = (await res.json()) as { items?: WatchlistItem[] };
      if (Array.isArray(data.items)) {
        setWatchlistItems(data.items);
      }
    }
  };

  return (
    <div className="ob-ambient-bg flex min-h-screen flex-col bg-[var(--ob-bg)]">
      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        timeframe={timeframe}
        onTimeframeChange={handleTimeframeChange}
        scanMeta={board.scanMeta}
        sseConnected={sseConnected}
        isStepping={isStepping}
        theme={theme}
        user={user}
        nseSession={nseSession}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onStepBar={() => void handleStepBar()}
        onToggleCadence={() => void handleToggleCadence()}
        onOpenCsvModal={() => setCsvModalOpen(true)}
        onOpenSettingsModal={() => setSettingsModalOpen(true)}
        onOpenBrokerModal={() => setBrokerModalOpen(true)}
        onOpenAuthModal={() => setAuthModalOpen(true)}
        onToggleFeedMode={() => void handleToggleFeedMode()}
      />

      <main className="mx-auto flex w-full max-w-[1920px] flex-1 flex-col gap-4 px-4 py-4">
        {activeTab === 'tiles' && (
          <ObTileGrid
            rows={board.rows}
            sectors={board.sectors}
            selectedSector={selectedSector}
            onSelectSector={setSelectedSector}
            search={search}
            onSearchChange={setSearch}
            signalFilter={tileSignalFilter}
            onSignalChange={setTileSignalFilter}
            tileLimit={tileLimit}
            onTileLimitChange={setTileLimit}
            watchlistSymbols={watchlistSet}
            watchlistOnly={watchlistOnly}
            onToggleWatchlistOnly={() => {
              if (!user && !watchlistOnly) {
                setAuthModalOpen(true);
                return;
              }
              setWatchlistOnly((w) => !w);
            }}
            onSelectSymbol={handleOpenSymbol}
          />
        )}

        {activeTab === 'board' && (
          <DualStrengthBoard
            rows={board.rows}
            sectors={board.sectors}
            selectedSector={selectedSector}
            onSelectSector={setSelectedSector}
            search={search}
            onSearchChange={setSearch}
            scanMeta={board.scanMeta}
            sseConnected={sseConnected}
            onSelectSymbol={handleOpenSymbol}
          />
        )}

        {activeTab === 'xray' && (
          <MarketXRay
            rows={board.rows}
            stats={board.stats}
            sectors={board.sectors}
            onSelectSectorAndGoTiles={(sector) => {
              setSelectedSector(sector);
              setActiveTab('tiles');
            }}
            onSelectSymbol={handleOpenSymbol}
          />
        )}

        {activeTab === 'table' && (
          <div className="h-[calc(100vh-195px)] min-h-[580px]">
            <StrengthBoard
              rows={filteredTableRows}
              totalCount={board.rows.length}
              selectedSymbol={selectedSymbol}
              onSelectSymbol={handleOpenSymbol}
              search={search}
              onSearchChange={setSearch}
              directionFilter={directionFilter}
              onDirectionChange={setDirectionFilter}
              signalFilter={tableSignalFilter}
              onSignalChange={setTableSignalFilter}
              sortBy={sortBy}
              sortDir={sortDir}
              onSortChange={handleSortChange}
              loading={loadingBoard}
            />
          </div>
        )}

        {activeTab === 'backtest' && (
          <BacktestLab
            symbols={universeSymbols}
            initialSymbol={selectedSymbol}
            initialTimeframe={timeframe}
          />
        )}

        {activeTab === 'alerts' && (
          <AlertsCenter
            user={user}
            symbols={universeSymbols}
            timeframe={timeframe}
            onOpenAuthModal={() => setAuthModalOpen(true)}
          />
        )}

        {activeTab === 'portfolio' && (
          <PaperPortfolioView
            user={user}
            rows={board.rows}
            onSelectSymbol={handleOpenSymbol}
            onOpenAuthModal={() => setAuthModalOpen(true)}
          />
        )}

        {activeTab !== 'backtest' &&
          activeTab !== 'alerts' &&
          activeTab !== 'portfolio' && (
            <AlertsRail
              alerts={board.alerts}
              scanMeta={board.scanMeta}
              sseConnected={sseConnected}
              onSelectSymbol={handleOpenSymbol}
            />
          )}
      </main>

      <ComplianceFooter scanMeta={board.scanMeta} nseSession={nseSession} />

      <StockDetailModal
        open={detailModalOpen}
        selectedSymbol={selectedSymbol}
        detail={detail}
        rankIndex={selectedRank}
        totalUniverse={board.rows.length}
        loading={loadingDetail}
        theme={theme}
        scanMeta={board.scanMeta}
        sseConnected={sseConnected}
        user={user}
        isWatchlisted={watchlistSet.has(selectedSymbol)}
        onToggleWatchlist={(sym) => void handleToggleWatchlist(sym)}
        onOpenAuthModal={() => setAuthModalOpen(true)}
        onClose={() => setDetailModalOpen(false)}
        onSelectTimeframe={handleTimeframeChange}
      />

      <CsvImportModal
        open={csvModalOpen}
        defaultTimeframe={timeframe}
        onClose={() => setCsvModalOpen(false)}
        onImported={handleImportedCsv}
      />

      <SettingsModal
        open={settingsModalOpen}
        config={board.config ?? DEFAULT_SCANNER_CONFIG}
        cadence={board.scanMeta.cadence}
        onClose={() => setSettingsModalOpen(false)}
        onSave={handleSaveSettings}
      />

      <BrokerModal
        open={brokerModalOpen}
        onClose={() => setBrokerModalOpen(false)}
      />

      <AuthModal
        open={authModalOpen}
        user={user}
        watchlistCount={watchlistItems.length}
        onClose={() => setAuthModalOpen(false)}
        onAuthChange={handleAuthChange}
      />
    </div>
  );
}

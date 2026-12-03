'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_SCANNER_CONFIG,
  type BoardResponse,
  type Direction,
  type ScannerCadence,
  type ScannerConfig,
  type SymbolDetailResponse,
  type Timeframe,
} from '@/lib/smc/types';
import { AlertsRail } from './AlertsRail';
import { BrokerModal } from './BrokerModal';
import { CsvImportModal } from './CsvImportModal';
import { DualStrengthBoard } from './DualStrengthBoard';
import { MarketXRay } from './MarketXRay';
import { ObTileGrid, type TileSignalFilter } from './ObTileGrid';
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

  const fetchDetail = useCallback(async (sym: string, tf: Timeframe) => {
    detailAbortRef.current?.abort();
    const controller = new AbortController();
    detailAbortRef.current = controller;
    const reqId = ++detailReqIdRef.current;

    setLoadingDetail(true);
    try {
      const res = await fetch(
        `/api/symbol/${encodeURIComponent(sym)}?timeframe=${tf}`,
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
      if (!controller.signal.aborted && reqId === detailReqIdRef.current) {
        setLoadingDetail(false);
      }
    }
  }, []);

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
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onStepBar={() => void handleStepBar()}
        onToggleCadence={() => void handleToggleCadence()}
        onOpenCsvModal={() => setCsvModalOpen(true)}
        onOpenSettingsModal={() => setSettingsModalOpen(true)}
        onOpenBrokerModal={() => setBrokerModalOpen(true)}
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

        <AlertsRail
          alerts={board.alerts}
          scanMeta={board.scanMeta}
          sseConnected={sseConnected}
          onSelectSymbol={handleOpenSymbol}
        />
      </main>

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
    </div>
  );
}

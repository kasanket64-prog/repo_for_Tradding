import { parseOhlcvCsv } from '@/lib/adapters/csv';
import { SimulatedNseFnoAdapter } from '@/lib/adapters/simulator';
import {
  fetchLiveNseCandles,
  PRIORITY_NSE_SYMBOLS,
  type LiveCandleSeries,
} from '@/lib/adapters/yahoo-nse';
import { evaluateAllUserRulesOnScan } from '@/lib/alerts/background-evaluator';
import { analyzeSmc } from '@/lib/smc/detector';
import { buildBoardRow } from '@/lib/smc/scoring';
import {
  DEFAULT_SCANNER_CONFIG,
  type BoardResponse,
  type BoardRow,
  type BoardStats,
  type Candle,
  type Direction,
  type MtfEntry,
  type ScannerAlert,
  type ScannerCadence,
  type ScannerConfig,
  type ScanMeta,
  type SectorSummary,
  type SmcAnalysis,
  type StockMeta,
  type SymbolDetailResponse,
  type Timeframe,
} from '@/lib/smc/types';

export interface BoardQuery {
  timeframe?: Timeframe;
  search?: string;
  direction?: 'all' | Direction;
  signal?: 'all' | 'retest' | 'sweep' | 'fvg' | 'structure';
  sector?: string;
  sortBy?: 'strength' | 'distance' | 'rvol' | 'change';
  sortDir?: 'asc' | 'desc';
}

interface CachedEntry {
  meta: StockMeta;
  candles: Candle[];
  analysis: SmcAnalysis;
  row: BoardRow;
  dataSource: 'live' | 'simulated' | 'csv';
  lastCandleTime: number;
  fetchedAt: number;
}

interface TimeframeSnapshot {
  entries: Map<string, CachedEntry>;
  rows: BoardRow[];
  stats: BoardStats;
  sectors: SectorSummary[];
}

export interface CsvImportInput {
  symbol: string;
  name?: string;
  sector?: string;
  timeframe?: Timeframe;
  csvText: string;
}

type StreamListener = (timeframe: Timeframe, payload: BoardResponse) => void;

const ALL_TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1h'];

export class OrderBlockScannerEngine {
  private readonly adapter = new SimulatedNseFnoAdapter(180);
  private readonly csvOverrides = new Map<
    string,
    { meta: StockMeta; candles: Candle[]; timeframe: Timeframe }
  >();
  private readonly snapshots = new Map<Timeframe, TimeframeSnapshot>();
  private readonly listeners = new Set<StreamListener>();
  private readonly alerts: ScannerAlert[] = [];
  private readonly seenAlertKeys = new Set<string>();

  private config: ScannerConfig = { ...DEFAULT_SCANNER_CONFIG };
  private cadence: ScannerCadence = 'fast15s';
  private scanCount = 0;
  private lastScanMs = 0;
  private lastUpdatedAt = Date.now();
  private timer: ReturnType<typeof setInterval> | null = null;
  private liveRefreshTimer: ReturnType<typeof setInterval> | null = null;
  private tickCycle = 0;
  private liveCursor = 0;
  private isLiveSyncing = false;
  private readonly enableBackgroundAlerts: boolean;
  private liveFeedEnabled: boolean;
  private readonly liveCache = new Map<string, Map<Timeframe, LiveCandleSeries>>();

  constructor(
    options: { enableBackgroundAlerts?: boolean; enableLiveFeed?: boolean } = {},
  ) {
    this.enableBackgroundAlerts = Boolean(options.enableBackgroundAlerts);
    this.liveFeedEnabled = Boolean(options.enableLiveFeed);
    this.computeTimeframe('5m', true);
    this.startTimer();
    if (this.liveFeedEnabled) {
      this.startLiveRefreshLoop();
    }
  }

  private getEffectiveMetaAndCandles(
    symbol: string,
    timeframe: Timeframe,
  ): {
    meta: StockMeta;
    candles: Candle[];
    isCustomCsv: boolean;
    dataSource: 'live' | 'simulated' | 'csv';
    lastCandleTime: number;
    fetchedAt: number;
  } | null {
    const key = symbol.toUpperCase();
    const override = this.csvOverrides.get(key);
    if (override) {
      const lastCandleTime =
        override.candles[override.candles.length - 1]?.time ?? 0;
      return {
        meta: override.meta,
        candles: override.candles,
        isCustomCsv: true,
        dataSource: 'csv',
        lastCandleTime,
        fetchedAt: this.lastUpdatedAt,
      };
    }

    const meta = this.adapter.getMeta(key);
    if (!meta) return null;

    if (this.liveFeedEnabled) {
      const liveSeries = this.liveCache.get(key)?.get(timeframe);
      if (liveSeries && liveSeries.candles.length >= 10) {
        const lastCandleTime =
          liveSeries.marketTimeSec ||
          liveSeries.candles[liveSeries.candles.length - 1].time;
        return {
          meta,
          candles: liveSeries.candles,
          isCustomCsv: false,
          dataSource: 'live',
          lastCandleTime,
          fetchedAt: liveSeries.fetchedAt,
        };
      }
    }

    const candles = this.adapter.getCandles(key, timeframe, 180);
    return {
      meta,
      candles,
      isCustomCsv: false,
      dataSource: 'simulated',
      lastCandleTime: candles[candles.length - 1]?.time ?? 0,
      fetchedAt: this.lastUpdatedAt,
    };
  }

  private buildEntryForSymbol(symbol: string, timeframe: Timeframe): CachedEntry | null {
    const data = this.getEffectiveMetaAndCandles(symbol, timeframe);
    if (!data) return null;

    const analysis = analyzeSmc(data.candles, this.config, timeframe);
    const row = buildBoardRow(
      data.meta,
      data.candles,
      analysis,
      timeframe,
      data.isCustomCsv,
    );
    row.dataSource = data.dataSource;
    row.lastBarTime = data.lastCandleTime;

    return {
      meta: data.meta,
      candles: data.candles,
      analysis,
      row,
      dataSource: data.dataSource,
      lastCandleTime: data.lastCandleTime,
      fetchedAt: data.fetchedAt,
    };
  }

  private storeLiveSeries(
    symbol: string,
    timeframe: Timeframe,
    series: LiveCandleSeries,
  ): void {
    const key = symbol.toUpperCase();
    let tfMap = this.liveCache.get(key);
    if (!tfMap) {
      tfMap = new Map();
      this.liveCache.set(key, tfMap);
    }
    tfMap.set(timeframe, series);
  }

  private collectUniverseSymbols(): string[] {
    const symbols = this.adapter.getUniverse().map((s) => s.symbol);
    for (const customSym of this.csvOverrides.keys()) {
      if (!this.adapter.getMeta(customSym)) {
        symbols.unshift(customSym);
      }
    }
    return symbols;
  }

  private recordAlerts(rows: BoardRow[], timeframe: Timeframe): void {
    const now = Date.now();
    for (const row of rows) {
      if (row.primaryOb?.status === 'retesting') {
        const key = `${row.symbol}-${timeframe}-RETEST-${row.primaryOb.id}`;
        if (!this.seenAlertKeys.has(key)) {
          this.seenAlertKeys.add(key);
          this.alerts.unshift({
            id: `${key}-${now}`,
            symbol: row.symbol,
            timeframe,
            kind: 'OB_RETEST',
            direction: row.primaryOb.direction,
            price: row.ltp,
            message: `${row.symbol} testing ${row.primaryOb.direction.toUpperCase()} OB (${row.primaryOb.bottom.toFixed(2)}–${row.primaryOb.top.toFixed(2)})`,
            timestamp: now,
          });
        }
      }

      if (row.nearestLiquidity?.sweepReclaimed) {
        const dir: Direction =
          row.nearestLiquidity.side === 'sell_side' ? 'bullish' : 'bearish';
        const key = `${row.symbol}-${timeframe}-SWEEP-${row.nearestLiquidity.kind}-${row.nearestLiquidity.price}`;
        if (!this.seenAlertKeys.has(key)) {
          this.seenAlertKeys.add(key);
          this.alerts.unshift({
            id: `${key}-${now}`,
            symbol: row.symbol,
            timeframe,
            kind: 'LIQUIDITY_SWEEP',
            direction: dir,
            price: row.nearestLiquidity.price,
            message: `${row.symbol} reclaimed ${row.nearestLiquidity.kind} sweep @ ₹${row.nearestLiquidity.price.toFixed(2)}`,
            timestamp: now,
          });
        }
      }

      if (row.latestBreak?.kind === 'CHoCH') {
        const key = `${row.symbol}-${timeframe}-CHOCH-${row.latestBreak.time}`;
        if (!this.seenAlertKeys.has(key)) {
          this.seenAlertKeys.add(key);
          this.alerts.unshift({
            id: `${key}-${now}`,
            symbol: row.symbol,
            timeframe,
            kind: 'CHOCH',
            direction: row.latestBreak.direction,
            price: row.ltp,
            message: `${row.symbol} ${row.latestBreak.direction.toUpperCase()} CHoCH confirmed @ ₹${row.ltp.toFixed(2)}`,
            timestamp: now,
          });
        }
      }
    }

    if (this.alerts.length > 40) {
      this.alerts.length = 40;
    }
    if (this.seenAlertKeys.size > 2000) {
      this.seenAlertKeys.clear();
    }
  }

  private computeTimeframe(timeframe: Timeframe, seedAlerts = false): TimeframeSnapshot {
    const t0 = performance.now();
    const symbols = this.collectUniverseSymbols();
    const entries = new Map<string, CachedEntry>();
    const rows: BoardRow[] = [];

    for (const sym of symbols) {
      const entry = this.buildEntryForSymbol(sym, timeframe);
      if (!entry) continue;
      entries.set(sym, entry);
      rows.push(entry.row);
    }

    rows.sort((a, b) => b.strengthScore - a.strengthScore);

    let bullishCount = 0;
    let bearishCount = 0;
    let activeRetests = 0;
    let reclaimedSweeps = 0;
    let highConvictionCount = 0;

    const sectorMap = new Map<
      string,
      {
        stockCount: number;
        bullishCount: number;
        bearishCount: number;
        sumStrength: number;
        sumChangePct: number;
        retestCount: number;
      }
    >();

    for (const r of rows) {
      if (r.direction === 'bullish') bullishCount++;
      else bearishCount++;
      if (r.primaryOb?.status === 'retesting') activeRetests++;
      if (r.recentSweep) reclaimedSweeps++;
      if (r.strengthScore >= 75) highConvictionCount++;

      const sec = sectorMap.get(r.sector) ?? {
        stockCount: 0,
        bullishCount: 0,
        bearishCount: 0,
        sumStrength: 0,
        sumChangePct: 0,
        retestCount: 0,
      };
      sec.stockCount++;
      if (r.direction === 'bullish') sec.bullishCount++;
      else sec.bearishCount++;
      sec.sumStrength += r.strengthScore;
      sec.sumChangePct += r.changePct;
      if (r.primaryOb?.status === 'retesting') sec.retestCount++;
      sectorMap.set(r.sector, sec);
    }

    const sectors: SectorSummary[] = Array.from(sectorMap.entries())
      .map(([sector, agg]) => ({
        sector,
        stockCount: agg.stockCount,
        bullishCount: agg.bullishCount,
        bearishCount: agg.bearishCount,
        avgStrength: Math.round(agg.sumStrength / Math.max(1, agg.stockCount)),
        avgChangePct: Number((agg.sumChangePct / Math.max(1, agg.stockCount)).toFixed(2)),
        retestCount: agg.retestCount,
      }))
      .sort((a, b) => b.avgStrength - a.avgStrength);

    const snapshot: TimeframeSnapshot = {
      entries,
      rows,
      stats: {
        totalStocks: rows.length,
        bullishCount,
        bearishCount,
        activeRetests,
        reclaimedSweeps,
        highConvictionCount,
      },
      sectors,
    };

    this.snapshots.set(timeframe, snapshot);
    this.lastScanMs = Number((performance.now() - t0).toFixed(1));
    this.scanCount++;
    this.lastUpdatedAt = Date.now();

    if (seedAlerts || this.alerts.length < 10) {
      this.recordAlerts(rows.slice(0, 35), timeframe);
    } else {
      this.recordAlerts(rows.slice(0, 20), timeframe);
    }

    return snapshot;
  }

  private getSnapshot(timeframe: Timeframe): TimeframeSnapshot {
    return this.snapshots.get(timeframe) ?? this.computeTimeframe(timeframe);
  }

  getScanMeta(): ScanMeta {
    const liveCoverageCount = this.liveFeedEnabled ? this.liveCache.size : 0;
    const isLiveActive = this.liveFeedEnabled && liveCoverageCount > 0;
    return {
      lastScanMs: this.lastScanMs,
      scanCount: this.scanCount,
      lastUpdatedAt: this.lastUpdatedAt,
      cadence: this.cadence,
      adapterName: isLiveActive ? 'NSE Market' : this.adapter.name,
      adapterMode: isLiveActive ? 'broker' : this.adapter.mode,
      liveCoverageCount,
    };
  }

  getBoard(query: BoardQuery = {}): BoardResponse {
    const timeframe: Timeframe = query.timeframe ?? '5m';
    const snap = this.getSnapshot(timeframe);

    let filtered = snap.rows.slice();

    if (query.search && query.search.trim().length > 0) {
      const q = query.search.trim().toLowerCase();
      filtered = filtered.filter(
        (r) =>
          r.symbol.toLowerCase().includes(q) ||
          r.name.toLowerCase().includes(q) ||
          r.sector.toLowerCase().includes(q),
      );
    }

    if (query.direction && query.direction !== 'all') {
      filtered = filtered.filter((r) => r.direction === query.direction);
    }

    if (query.sector && query.sector !== 'ALL') {
      filtered = filtered.filter((r) => r.sector === query.sector);
    }

    if (query.signal && query.signal !== 'all') {
      filtered = filtered.filter((r) => {
        if (query.signal === 'retest') {
          return r.primaryOb?.status === 'retesting';
        }
        if (query.signal === 'sweep') {
          return Boolean(r.nearestLiquidity?.swept);
        }
        if (query.signal === 'fvg') {
          return Boolean(r.primaryOb?.hasFvg);
        }
        if (query.signal === 'structure') {
          return Boolean(r.latestBreak);
        }
        return true;
      });
    }

    const sortBy = query.sortBy ?? 'strength';
    const sortDir = query.sortDir ?? 'desc';
    const factor = sortDir === 'asc' ? 1 : -1;

    filtered.sort((a, b) => {
      if (a.isCustomCsv !== b.isCustomCsv) {
        return a.isCustomCsv ? -1 : 1;
      }
      if (sortBy === 'distance') {
        const da = a.primaryOb?.distancePct ?? 999;
        const db = b.primaryOb?.distancePct ?? 999;
        return (da - db) * factor;
      }
      if (sortBy === 'rvol') {
        return (a.rvol - b.rvol) * factor;
      }
      if (sortBy === 'change') {
        return (a.changePct - b.changePct) * factor;
      }
      return (a.strengthScore - b.strengthScore) * factor;
    });

    return {
      timeframe,
      rows: filtered,
      stats: snap.stats,
      sectors: snap.sectors,
      alerts: this.alerts.slice(0, 25),
      scanMeta: this.getScanMeta(),
      config: { ...this.config },
    };
  }

  getSymbolDetail(
    symbol: string,
    timeframe: Timeframe = '5m',
  ): SymbolDetailResponse | null {
    const key = symbol.toUpperCase();
    const snap = this.getSnapshot(timeframe);
    let entry = snap.entries.get(key);

    if (!entry) {
      entry = this.buildEntryForSymbol(key, timeframe) ?? undefined;
      if (!entry) return null;
    }

    const mtfSummary: MtfEntry[] = ALL_TIMEFRAMES.map((tf) => {
      const tfSnap = this.getSnapshot(tf);
      const tfEntry = tfSnap.entries.get(key);
      if (!tfEntry) {
        return {
          timeframe: tf,
          trend: 'neutral',
          activeObCount: 0,
          retestingCount: 0,
          nearestObDirection: null,
          nearestObDistancePct: null,
        };
      }
      const activeObs = tfEntry.analysis.orderBlocks.filter(
        (ob) => ob.status === 'unmitigated' || ob.status === 'retesting',
      );
      const retestingCount = activeObs.filter(
        (ob) => ob.status === 'retesting',
      ).length;
      return {
        timeframe: tf,
        trend: tfEntry.analysis.trend,
        activeObCount: activeObs.length,
        retestingCount,
        nearestObDirection: tfEntry.row.primaryOb?.direction ?? null,
        nearestObDistancePct: tfEntry.row.primaryOb?.distancePct ?? null,
      };
    });

    return {
      meta: entry.meta,
      timeframe,
      candles: entry.candles,
      analysis: entry.analysis,
      row: entry.row,
      mtfSummary,
      scanMeta: this.getScanMeta(),
      dataSource: entry.dataSource,
      lastCandleTime: entry.lastCandleTime,
      fetchedAt: entry.fetchedAt,
    };
  }

  private refreshCachedEntry(symbol: string, timeframe: Timeframe): void {
    const snap = this.snapshots.get(timeframe);
    if (!snap) return;
    const updated = this.buildEntryForSymbol(symbol, timeframe);
    if (!updated) return;
    snap.entries.set(symbol, updated);
    const idx = snap.rows.findIndex((r) => r.symbol === symbol);
    if (idx >= 0) {
      snap.rows[idx] = updated.row;
    }
  }

  async getSymbolDetailLive(
    symbol: string,
    timeframe: Timeframe = '5m',
    forceRefresh = false,
  ): Promise<SymbolDetailResponse | null> {
    const key = symbol.toUpperCase();
    const hasMeta =
      this.csvOverrides.has(key) || this.adapter.getMeta(key) !== undefined;
    if (!hasMeta) return null;

    if (this.liveFeedEnabled && !this.csvOverrides.has(key)) {
      const primary = await fetchLiveNseCandles(key, timeframe, { forceRefresh });
      if (primary) {
        this.storeLiveSeries(key, timeframe, primary);
        this.refreshCachedEntry(key, timeframe);
        this.lastUpdatedAt = Date.now();
      }

      if (!forceRefresh) {
        const missingTfs = ALL_TIMEFRAMES.filter(
          (tf) => tf !== timeframe && !this.liveCache.get(key)?.has(tf),
        );
        if (missingTfs.length > 0) {
          const results = await Promise.allSettled(
            missingTfs.map(async (tf) => ({
              tf,
              series: await fetchLiveNseCandles(key, tf),
            })),
          );
          for (const res of results) {
            if (res.status === 'fulfilled' && res.value.series) {
              this.storeLiveSeries(key, res.value.tf, res.value.series);
              this.refreshCachedEntry(key, res.value.tf);
            }
          }
        }
      }
    }

    return this.getSymbolDetail(key, timeframe);
  }

  setFeedMode(mode: 'live' | 'simulated'): ScanMeta {
    this.liveFeedEnabled = mode === 'live';
    if (this.liveFeedEnabled) {
      this.startLiveRefreshLoop();
    } else if (this.liveRefreshTimer) {
      clearInterval(this.liveRefreshTimer);
      this.liveRefreshTimer = null;
    }

    this.snapshots.clear();
    this.computeTimeframe('5m');
    this.broadcast();
    return this.getScanMeta();
  }

  importCsv(input: CsvImportInput): {
    symbol: string;
    row: BoardRow;
    candleCount: number;
    timeframe: Timeframe;
  } {
    const cleanSymbol = input.symbol
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9._&-]/g, '');
    if (!cleanSymbol) {
      throw new Error('Symbol name is required (e.g. RELIANCE or NIFTY_CUSTOM).');
    }

    const timeframe: Timeframe = input.timeframe ?? '5m';
    const candles = parseOhlcvCsv(input.csvText);
    const existingMeta = this.adapter.getMeta(cleanSymbol);

    const meta: StockMeta = existingMeta ?? {
      symbol: cleanSymbol,
      name: input.name?.trim() || `${cleanSymbol} (CSV Import)`,
      sector: input.sector?.trim() || 'Custom CSV',
      lotSize: 1,
      basePrice: candles[candles.length - 1].close,
      volatility: 0.015,
      tickSize: 0.05,
    };

    this.csvOverrides.set(cleanSymbol, { meta, candles, timeframe });
    this.snapshots.clear();
    const snap = this.computeTimeframe(timeframe);
    const entry = snap.entries.get(cleanSymbol);
    if (!entry) {
      throw new Error('Failed to analyze imported CSV series.');
    }

    this.broadcast();
    return {
      symbol: cleanSymbol,
      row: entry.row,
      candleCount: candles.length,
      timeframe,
    };
  }

  stepAndScan(mode: 'tick' | 'bar' = 'bar'): BoardResponse {
    if (mode === 'bar') {
      this.adapter.stepBar();
    } else {
      this.adapter.stepTick();
    }

    const activeTimeframes = Array.from(this.snapshots.keys());
    if (activeTimeframes.length === 0) {
      activeTimeframes.push('5m');
    }
    for (const tf of activeTimeframes) {
      const snap = this.computeTimeframe(tf);
      if (this.enableBackgroundAlerts) {
        void evaluateAllUserRulesOnScan(
          snap.rows,
          tf,
          this.getScanMeta().adapterMode !== 'broker',
        ).catch(() => {
          // Non-fatal background alert failure
        });
      }
    }

    this.broadcast();
    return this.getBoard({ timeframe: activeTimeframes[0] });
  }

  updateSettings(
    partialConfig?: Partial<ScannerConfig>,
    cadence?: ScannerCadence,
  ): { config: ScannerConfig; scanMeta: ScanMeta } {
    if (partialConfig) {
      this.config = {
        ...this.config,
        ...partialConfig,
        swingLookback: Math.max(
          2,
          Math.min(8, Math.round(partialConfig.swingLookback ?? this.config.swingLookback)),
        ),
        atrPeriod: Math.max(
          5,
          Math.min(30, Math.round(partialConfig.atrPeriod ?? this.config.atrPeriod)),
        ),
        displacementAtrMult: Math.max(
          0.8,
          Math.min(
            3.0,
            Number(partialConfig.displacementAtrMult ?? this.config.displacementAtrMult),
          ),
        ),
        liquidityTolerancePct: Math.max(
          0.05,
          Math.min(
            0.8,
            Number(
              partialConfig.liquidityTolerancePct ?? this.config.liquidityTolerancePct,
            ),
          ),
        ),
        maxActiveObs: Math.max(
          2,
          Math.min(12, Math.round(partialConfig.maxActiveObs ?? this.config.maxActiveObs)),
        ),
      };
      this.snapshots.clear();
      this.computeTimeframe('5m');
    }

    if (cadence && cadence !== this.cadence) {
      this.cadence = cadence;
      this.startTimer();
    }

    this.broadcast();
    return {
      config: { ...this.config },
      scanMeta: this.getScanMeta(),
    };
  }

  subscribe(listener: StreamListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private broadcast(): void {
    if (this.listeners.size === 0) return;
    const cachedByTf = new Map<Timeframe, BoardResponse>();
    for (const listener of this.listeners) {
      // Deliver 5m by default; SSE route wraps per requested timeframe cleanly
      let payload = cachedByTf.get('5m');
      if (!payload) {
        payload = this.getBoard({ timeframe: '5m' });
        cachedByTf.set('5m', payload);
      }
      listener('5m', payload);
    }
  }

  private startTimer(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.cadence === 'paused') return;

    const intervalMs = this.cadence === 'fast15s' ? 15000 : 60000;
    this.timer = setInterval(() => {
      this.tickCycle++;
      if (this.cadence === 'standard60s' || this.tickCycle % 4 === 0) {
        this.stepAndScan('bar');
      } else {
        this.stepAndScan('tick');
      }
    }, intervalMs);

    if (typeof this.timer.unref === 'function') {
      this.timer.unref();
    }
  }

  private async fetchLiveBatch(symbols: readonly string[], timeframe: Timeframe): Promise<number> {
    if (!this.liveFeedEnabled) return 0;
    const results = await Promise.allSettled(
      symbols.map(async (sym) => ({
        sym,
        series: await fetchLiveNseCandles(sym, timeframe, { forceRefresh: true }),
      })),
    );
    let updatedCount = 0;
    for (const r of results) {
      if (r.status === 'fulfilled' && r.value.series) {
        this.storeLiveSeries(r.value.sym, timeframe, r.value.series);
        updatedCount += 1;
      }
    }
    return updatedCount;
  }

  private async warmPrioritySymbols(): Promise<void> {
    if (!this.liveFeedEnabled || this.isLiveSyncing) return;
    this.isLiveSyncing = true;
    try {
      for (let i = 0; i < PRIORITY_NSE_SYMBOLS.length; i += 8) {
        if (!this.liveFeedEnabled) break;
        const batch = PRIORITY_NSE_SYMBOLS.slice(i, i + 8);
        const hits = await this.fetchLiveBatch(batch, '5m');
        if (hits > 0 && this.liveFeedEnabled) {
          this.computeTimeframe('5m');
          this.broadcast();
        }
      }
    } finally {
      this.isLiveSyncing = false;
    }
  }

  private startLiveRefreshLoop(): void {
    if (this.liveRefreshTimer) {
      clearInterval(this.liveRefreshTimer);
      this.liveRefreshTimer = null;
    }
    if (!this.liveFeedEnabled) return;

    void this.warmPrioritySymbols();

    this.liveRefreshTimer = setInterval(() => {
      if (!this.liveFeedEnabled || this.cadence === 'paused' || this.isLiveSyncing) {
        return;
      }
      const universe = this.adapter.getUniverse().map((u) => u.symbol);
      if (universe.length === 0) return;
      const batch: string[] = [];
      for (let i = 0; i < 20; i++) {
        batch.push(universe[(this.liveCursor + i) % universe.length]);
      }
      this.liveCursor = (this.liveCursor + 20) % universe.length;

      this.isLiveSyncing = true;
      void this.fetchLiveBatch(batch, '5m')
        .then((hits) => {
          if (hits > 0 && this.liveFeedEnabled) {
            const snap = this.computeTimeframe('5m');
            if (this.enableBackgroundAlerts) {
              void evaluateAllUserRulesOnScan(snap.rows, '5m', false).catch(() => {});
            }
            this.broadcast();
          }
        })
        .finally(() => {
          this.isLiveSyncing = false;
        });
    }, 20_000);

    if (typeof this.liveRefreshTimer.unref === 'function') {
      this.liveRefreshTimer.unref();
    }
  }

  dispose(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.liveRefreshTimer) {
      clearInterval(this.liveRefreshTimer);
      this.liveRefreshTimer = null;
    }
  }
}

const globalForScanner = globalThis as typeof globalThis & {
  __orderBlockScanner?: OrderBlockScannerEngine;
};

export function getScannerEngine(): OrderBlockScannerEngine {
  if (!globalForScanner.__orderBlockScanner) {
    globalForScanner.__orderBlockScanner = new OrderBlockScannerEngine({
      enableBackgroundAlerts: process.env.ORDERBLOCK_DISABLE_BG_ALERTS !== 'true',
      enableLiveFeed: process.env.ORDERBLOCK_FEED_MODE !== 'simulated',
    });
  }
  return globalForScanner.__orderBlockScanner;
}

export type Timeframe = '1m' | '5m' | '15m' | '1h';

export type Direction = 'bullish' | 'bearish';

export type TrendBias = Direction | 'neutral';

export type ScannerCadence = 'fast15s' | 'standard60s' | 'paused';

export interface Candle {
  /** Unix timestamp in seconds */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface StockMeta {
  symbol: string;
  name: string;
  sector: string;
  lotSize: number;
  basePrice: number;
  volatility: number;
  tickSize: number;
}

export interface SwingPoint {
  index: number;
  time: number;
  price: number;
  type: 'high' | 'low';
}

export interface StructureBreak {
  id: string;
  index: number;
  time: number;
  kind: 'BOS' | 'CHoCH';
  direction: Direction;
  brokenPrice: number;
  closePrice: number;
}

export interface FairValueGap {
  id: string;
  index: number;
  time: number;
  direction: Direction;
  top: number;
  bottom: number;
  filled: boolean;
}

export type OrderBlockStatus = 'unmitigated' | 'retesting' | 'mitigated' | 'invalidated';

export interface OrderBlock {
  id: string;
  direction: Direction;
  createdIndex: number;
  createdTime: number;
  top: number;
  bottom: number;
  mid: number;
  displacementAtr: number;
  hasFvg: boolean;
  hasBos: boolean;
  rvol: number;
  status: OrderBlockStatus;
  touches: number;
  mitigatedTime?: number;
  strengthScore: number;
}

export type LiquidityKind = 'EQH' | 'EQL' | 'PDH' | 'PDL';

export interface LiquidityPool {
  id: string;
  kind: LiquidityKind;
  side: 'buy_side' | 'sell_side';
  price: number;
  startTime: number;
  touchTimes: number[];
  touchCount: number;
  swept: boolean;
  sweptTime?: number;
  sweepReclaimed: boolean;
}

export type TradeAction = 'BUY' | 'SELL' | 'HOLD';

export interface ChartSignal {
  id: string;
  index: number;
  time: number;
  action: TradeAction;
  price: number;
  confidence: number;
  reason: string;
}

export interface TradePlan {
  action: TradeAction;
  confidence: number;
  headline: string;
  reasons: string[];
  entryZone: { low: number; high: number };
  stopLoss: number;
  tp1: number;
  tp2: number;
  riskReward: number;
}

export interface SmcAnalysis {
  timeframe: Timeframe;
  trend: TrendBias;
  atr: number;
  rvol: number;
  swings: SwingPoint[];
  structureBreaks: StructureBreak[];
  fvgs: FairValueGap[];
  orderBlocks: OrderBlock[];
  liquidityPools: LiquidityPool[];
  tradeSignals: ChartSignal[];
  tradePlan: TradePlan;
}

export interface ScannerConfig {
  swingLookback: number;
  atrPeriod: number;
  displacementAtrMult: number;
  liquidityTolerancePct: number;
  requireFvg: boolean;
  maxActiveObs: number;
}

export const DEFAULT_SCANNER_CONFIG: ScannerConfig = {
  swingLookback: 3,
  atrPeriod: 14,
  displacementAtrMult: 1.35,
  liquidityTolerancePct: 0.18,
  requireFvg: false,
  maxActiveObs: 6,
};

export interface ScannerAlert {
  id: string;
  symbol: string;
  timeframe: Timeframe;
  kind: 'OB_RETEST' | 'LIQUIDITY_SWEEP' | 'CHOCH';
  direction: Direction;
  price: number;
  message: string;
  timestamp: number;
}

export interface ProfileBar {
  normVol: number;
  isOb: boolean;
}

export interface BoardRow {
  symbol: string;
  name: string;
  sector: string;
  lotSize: number;
  timeframe: Timeframe;
  ltp: number;
  pointChange: number;
  changePct: number;
  vwap: number;
  rvol: number;
  trend: TrendBias;
  direction: Direction;
  strengthScore: number;
  convictionDots: number;
  riskReward: number;
  targetPrice: number;
  invalidationPrice: number;
  recentSweep: boolean;
  profile: ProfileBar[];
  pricePositionPct: number;
  primaryOb: {
    id: string;
    direction: Direction;
    top: number;
    bottom: number;
    mid: number;
    status: OrderBlockStatus;
    distancePct: number;
    hasFvg: boolean;
    hasBos: boolean;
    displacementAtr: number;
    strengthScore: number;
  } | null;
  nearestLiquidity: {
    kind: LiquidityKind;
    side: 'buy_side' | 'sell_side';
    price: number;
    distancePct: number;
    swept: boolean;
    sweepReclaimed: boolean;
  } | null;
  latestBreak: {
    kind: 'BOS' | 'CHoCH';
    direction: Direction;
    time: number;
  } | null;
  signals: string[];
  sparkline: number[];
  isCustomCsv?: boolean;
  dataSource?: 'live' | 'simulated' | 'csv';
  lastBarTime?: number;
}

export interface SectorSummary {
  sector: string;
  stockCount: number;
  bullishCount: number;
  bearishCount: number;
  avgStrength: number;
  avgChangePct: number;
  retestCount: number;
}

export interface BoardStats {
  totalStocks: number;
  bullishCount: number;
  bearishCount: number;
  activeRetests: number;
  reclaimedSweeps: number;
  highConvictionCount: number;
}

export interface ScanMeta {
  lastScanMs: number;
  scanCount: number;
  lastUpdatedAt: number;
  cadence: ScannerCadence;
  adapterName: string;
  adapterMode: 'simulated' | 'csv' | 'broker';
  liveCoverageCount?: number;
}

export interface BoardResponse {
  timeframe: Timeframe;
  rows: BoardRow[];
  stats: BoardStats;
  sectors: SectorSummary[];
  alerts: ScannerAlert[];
  scanMeta: ScanMeta;
  config: ScannerConfig;
}

export interface MtfEntry {
  timeframe: Timeframe;
  trend: TrendBias;
  activeObCount: number;
  retestingCount: number;
  nearestObDirection: Direction | null;
  nearestObDistancePct: number | null;
}

export interface SymbolDetailResponse {
  meta: StockMeta;
  timeframe: Timeframe;
  candles: Candle[];
  analysis: SmcAnalysis;
  row: BoardRow;
  mtfSummary: MtfEntry[];
  scanMeta: ScanMeta;
  dataSource?: 'live' | 'simulated' | 'csv';
  lastCandleTime?: number;
  fetchedAt?: number;
}

import type { Direction, Timeframe } from '@/lib/smc/types';

export interface BacktestConfig {
  slippageBps: number;
  minConfidence: number;
  targetMode: 'TP1' | 'TP2';
  maxHoldBars: number;
  initialCapital: number;
  warmupBars: number;
}

export type BacktestExitReason = 'TARGET' | 'STOP_LOSS' | 'MAX_HOLD' | 'EOD';

export interface BacktestTrade {
  id: string;
  direction: Direction;
  signalBarIndex: number;
  signalTime: number;
  entryBarIndex: number;
  entryTime: number;
  exitBarIndex: number;
  exitTime: number;
  rawEntryPrice: number;
  entryPrice: number;
  exitPrice: number;
  stopLoss: number;
  targetPrice: number;
  confidence: number;
  reason: string;
  exitReason: BacktestExitReason;
  returnPct: number;
  slippageCostPct: number;
  rMultiple: number;
  pnlAmount: number;
  equityAfter: number;
}

export interface EquityPoint {
  barIndex: number;
  time: number;
  equity: number;
  drawdownPct: number;
}

export interface BacktestMetrics {
  barsTested: number;
  totalTrades: number;
  wins: number;
  losses: number;
  winRatePct: number;
  netReturnPct: number;
  profitFactor: number;
  expectancyPct: number;
  avgRMultiple: number;
  maxDrawdownPct: number;
  totalSlippageCostPct: number;
  initialCapital: number;
  finalEquity: number;
}

export interface BacktestResult {
  symbol: string;
  timeframe: Timeframe;
  dataSource: 'SIMULATION' | 'CSV IMPORT';
  config: BacktestConfig;
  metrics: BacktestMetrics;
  equityCurve: EquityPoint[];
  trades: BacktestTrade[];
  zeroLookaheadVerified: true;
  ranAt: number;
}

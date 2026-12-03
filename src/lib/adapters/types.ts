import type { Candle, StockMeta, Timeframe } from '@/lib/smc/types';

export interface MarketDataAdapter {
  readonly id: string;
  readonly name: string;
  readonly mode: 'simulated' | 'csv' | 'broker';
  getUniverse(): StockMeta[];
  getCandles(symbol: string, timeframe: Timeframe, limit?: number): Candle[];
  getStatus(): { connected: boolean; lastBarTime: number; message: string };
}

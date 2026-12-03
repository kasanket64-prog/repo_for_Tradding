import type { Direction } from '@/lib/smc/types';

export type OptionType = 'CE' | 'PE';

export type SpreadQuality = 'tight' | 'moderate' | 'wide';

export interface OptionGreeks {
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
  ivPct: number;
}

export interface OptionExpiryInfo {
  date: string;
  label: string;
  dte: number;
}

export interface OptionLeg {
  contractSymbol: string;
  optionType: OptionType;
  strike: number;
  expiry: string;
  expiryLabel: string;
  daysToExpiry: number;
  bid: number;
  ask: number;
  ltp: number;
  spreadAbs: number;
  spreadPct: number;
  spreadQuality: SpreadQuality;
  volume: number;
  openInterest: number;
  oiChange: number;
  greeks: OptionGreeks;
  quoteTimestamp: number;
}

export interface OptionChainRow {
  strike: number;
  isAtm: boolean;
  call: OptionLeg;
  put: OptionLeg;
}

export interface OptionChainResponse {
  symbol: string;
  spotPrice: number;
  lotSize: number;
  strikeStep: number;
  atmStrike: number;
  expiries: OptionExpiryInfo[];
  selectedExpiry: OptionExpiryInfo;
  rows: OptionChainRow[];
  quoteTimestamp: number;
  sourceMode: 'simulated' | 'broker';
  sourceName: string;
}

export interface PaperOptionPosition {
  id: string;
  symbol: string;
  contractSymbol: string;
  optionType: OptionType;
  strike: number;
  expiry: string;
  expiryLabel: string;
  lots: number;
  lotSize: number;
  quantity: number;
  side: 'BUY';
  entryAsk: number;
  entryBid: number;
  entrySpreadCost: number;
  entrySpot: number;
  stockInvalidation: number;
  stockTarget: number;
  stockSetupDirection: Direction;
  openedAt: number;
  status: 'OPEN' | 'CLOSED';
  exitBid?: number;
  closedAt?: number;
  realizedPnl?: number;
  closeReason?: string;
}

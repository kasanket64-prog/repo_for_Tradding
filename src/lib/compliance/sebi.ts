import type { TradeAction } from '@/lib/smc/types';

export interface TechnicalStateLabel {
  badge: string;
  shortMarker: string;
  tone: 'emerald' | 'rose' | 'amber';
  description: string;
}

/**
 * Translates internal algorithmic structure tags into objective pure-scanner state labels
 * so the dashboard stays clearly positioned as technical analysis rather than investment advice.
 */
export function formatTechnicalState(action: TradeAction): TechnicalStateLabel {
  if (action === 'BUY') {
    return {
      badge: 'BULLISH OB SETUP',
      shortMarker: 'DEMAND',
      tone: 'emerald',
      description: 'Demand Order Block & bullish structure alignment detected',
    };
  }
  if (action === 'SELL') {
    return {
      badge: 'BEARISH OB SETUP',
      shortMarker: 'SUPPLY',
      tone: 'rose',
      description: 'Supply Order Block & bearish structure alignment detected',
    };
  }
  return {
    badge: 'NEUTRAL / WAIT',
    shortMarker: 'WAIT',
    tone: 'amber',
    description: 'Price mid-range — awaiting clear Order Block zone reaction',
  };
}

export const SEBI_SHORT_DISCLAIMER =
  'Objective SMC technical scanner for educational research only · Not SEBI-registered investment advice · Derivatives involve substantial risk.';

export interface ComplianceDisclosureSection {
  id: string;
  title: string;
  body: string;
}

export const SEBI_FULL_DISCLOSURES: ComplianceDisclosureSection[] = [
  {
    id: 'non-ra',
    title: 'Pure Technical Screener (Not a SEBI Research Analyst / IA)',
    body: 'OrderBlock Terminal computes deterministic candlestick market-structure states (Order Blocks, Fair Value Gaps, Liquidity Sweeps, BOS/CHoCH). Zone highlights and reference levels are quantitative chart annotations and do not constitute personalized buy/sell recommendations or SEBI-registered Research Analyst (INH) calls.',
  },
  {
    id: 'derivatives-risk',
    title: 'SEBI Derivatives & Options Risk Notice',
    body: 'Futures and Options trading carries high risk of capital loss. Per SEBI studies, the majority of individual F&O traders incur net trading losses. Option premiums can decay rapidly from Theta and Implied Volatility contraction even when underlying stock structure moves favorably.',
  },
  {
    id: 'data-redistribution',
    title: 'NSE Data Redistribution Policy',
    body: 'Live public redistribution of NSE equities and option-chain ticks requires a commercial Info-Vendor agreement with NSE Data & Analytics Limited or an Authorized Real-Time Data Vendor (e.g., TrueData, Accelpix, Global Datafeeds). Unless connected to an authorized feed, this terminal operates strictly in Simulation or User CSV Import mode.',
  },
  {
    id: 'algo-execution',
    title: 'SEBI Retail Algo & Static IP Framework',
    body: 'This release executes zero real-money broker orders (paper simulation only). Any future broker execution module requires user-specific daily 2FA, broker-whitelisted Static IPv4 origin enforcement, order-rate caps (10 orders/sec), and broker empanelment under SEBI retail algo circulars.',
  },
];

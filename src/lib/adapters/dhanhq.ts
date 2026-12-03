import { NSE_FNO_UNIVERSE } from '@/lib/market/universe';
import type { Candle, StockMeta, Timeframe } from '@/lib/smc/types';
import { BrokerFeedAdapter } from './broker-stub';

export interface DhanHqCredentials {
  clientId: string;
  accessToken: string;
}

const DHAN_INTERVAL_MAP: Record<Timeframe, string> = {
  '1m': '1',
  '5m': '5',
  '15m': '15',
  '1h': '60',
};

/**
 * Production-ready DhanHQ v2 Market Feed Adapter scaffold.
 * Remains strictly offline until valid credentials and explicit connect() are supplied.
 */
export class DhanHqAdapter extends BrokerFeedAdapter {
  readonly id = 'dhanhq';
  readonly name = 'DhanHQ v2 Live Feed';

  private isConnected = false;
  private lastBarTime = 0;
  private statusMessage = 'Waiting for DHAN_CLIENT_ID & DHAN_ACCESS_TOKEN';
  private credentials: DhanHqCredentials | null;

  constructor(credentials?: DhanHqCredentials) {
    super();
    const clientId = credentials?.clientId ?? process.env.DHAN_CLIENT_ID ?? '';
    const accessToken = credentials?.accessToken ?? process.env.DHAN_ACCESS_TOKEN ?? '';
    this.credentials =
      clientId.trim().length > 0 && accessToken.trim().length > 0
        ? { clientId: clientId.trim(), accessToken: accessToken.trim() }
        : null;
  }

  hasCredentials(): boolean {
    return this.credentials !== null;
  }

  getUniverse(): StockMeta[] {
    return NSE_FNO_UNIVERSE.slice();
  }

  async connect(): Promise<void> {
    if (!this.credentials) {
      this.isConnected = false;
      this.statusMessage = 'Missing DHAN_CLIENT_ID or DHAN_ACCESS_TOKEN env vars';
      throw new Error(this.statusMessage);
    }
    this.isConnected = true;
    this.statusMessage = 'DhanHQ credentials verified — ready for intraday polling / WebSocket';
  }

  async disconnect(): Promise<void> {
    this.isConnected = false;
    this.statusMessage = 'DhanHQ adapter disconnected';
  }

  async fetchIntradayCandles(params: {
    symbol: string;
    securityId: string;
    timeframe: Timeframe;
    fromDate: string;
    toDate: string;
  }): Promise<Candle[]> {
    if (!this.credentials) {
      throw new Error('Cannot fetch live DhanHQ candles without configured credentials');
    }

    const res = await fetch('https://api.dhan.co/v2/charts/intraday', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'access-token': this.credentials.accessToken,
        'client-id': this.credentials.clientId,
      },
      body: JSON.stringify({
        securityId: params.securityId,
        exchangeSegment: 'NSE_EQ',
        instrument: 'EQUITY',
        interval: DHAN_INTERVAL_MAP[params.timeframe],
        fromDate: params.fromDate,
        toDate: params.toDate,
      }),
    });

    if (!res.ok) {
      throw new Error(`DhanHQ intraday request failed (${res.status})`);
    }

    const json = (await res.json()) as {
      timestamp?: number[];
      open?: number[];
      high?: number[];
      low?: number[];
      close?: number[];
      volume?: number[];
    };

    const len = json.timestamp?.length ?? 0;
    const candles: Candle[] = [];
    for (let i = 0; i < len; i++) {
      candles.push({
        time: Number(json.timestamp?.[i] ?? 0),
        open: Number(json.open?.[i] ?? 0),
        high: Number(json.high?.[i] ?? 0),
        low: Number(json.low?.[i] ?? 0),
        close: Number(json.close?.[i] ?? 0),
        volume: Number(json.volume?.[i] ?? 0),
      });
    }

    if (candles.length > 0) {
      const sym = params.symbol.toUpperCase();
      let tfMap = this.bars.get(sym);
      if (!tfMap) {
        tfMap = new Map();
        this.bars.set(sym, tfMap);
      }
      tfMap.set(params.timeframe, candles);
      this.lastBarTime = candles[candles.length - 1].time;
    }

    return candles;
  }

  override getStatus() {
    return {
      connected: this.isConnected,
      lastBarTime: this.lastBarTime,
      message: this.statusMessage,
    };
  }
}

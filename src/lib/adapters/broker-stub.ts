import type { Candle, StockMeta, Timeframe } from '@/lib/smc/types';
import type { MarketDataAdapter } from './types';

export interface BrokerAdapterBlueprint {
  id: string;
  broker: string;
  transport: string;
  envVars: string[];
  rateLimitNote: string;
  docsUrl: string;
  sampleSnippet: string;
}

export const BROKER_ADAPTER_BLUEPRINTS: BrokerAdapterBlueprint[] = [
  {
    id: 'zerodha-kite',
    broker: 'Zerodha Kite Connect',
    transport: 'KiteTicker WebSocket + Historical Candles REST',
    envVars: ['KITE_API_KEY', 'KITE_ACCESS_TOKEN'],
    rateLimitNote: '3 historical requests/sec; up to 3,000 instrument tokens per WebSocket connection',
    docsUrl: 'https://kite.trade/docs/connect/v3/',
    sampleSnippet: `// Map KiteTicker binary ticks -> 1m/5m/15m/1h Candle[] buffers
const ticker = new KiteTicker({ api_key: process.env.KITE_API_KEY!, access_token: process.env.KITE_ACCESS_TOKEN! });
ticker.on('ticks', (ticks) => aggregator.ingestTicks(ticks));`,
  },
  {
    id: 'dhanhq',
    broker: 'DhanHQ v2 Market Feed',
    transport: 'Binary WebSocket v2 + Intraday Minute Chart API',
    envVars: ['DHAN_CLIENT_ID', 'DHAN_ACCESS_TOKEN'],
    rateLimitNote: 'Up to 5,000 NSE_EQ / NSE_FNO security IDs across 5 WebSocket connections',
    docsUrl: 'https://dhanhq.co/docs/v2/',
    sampleSnippet: `// Subscribe NSE_FNO security IDs via DhanHQ v2 WebSocket
ws.send(JSON.stringify({ RequestCode: 15, InstrumentCount: tokens.length, InstrumentList: tokens }));`,
  },
  {
    id: 'upstox',
    broker: 'Upstox API v2',
    transport: 'Protobuf MarketDataStreamer + Intraday Candle v2',
    envVars: ['UPSTOX_ACCESS_TOKEN'],
    rateLimitNote: 'Sub-second protobuf ticks; direct 1m/30m historical intraday endpoints',
    docsUrl: 'https://upstox.com/developer/api-documentation/',
    sampleSnippet: `// Decode Upstox MarketDataFeedV3 protobuf frames into OHLCV bars
const feed = await fetch('https://api.upstox.com/v2/feed/market-data-feed/authorize', { headers });`,
  },
  {
    id: 'fyers',
    broker: 'Fyers API v3',
    transport: 'FyersDataSocket + History v3 Endpoint',
    envVars: ['FYERS_APP_ID', 'FYERS_ACCESS_TOKEN'],
    rateLimitNote: '200 symbols per WebSocket batch, native 1/5/15/60m resolution query',
    docsUrl: 'https://myapi.fyers.in/docsv3',
    sampleSnippet: `// Fetch NSE:RELIANCE-EQ 5m candles from Fyers v3 history
const url = 'https://api-t1.fyers.in/data/history?symbol=NSE:RELIANCE-EQ&resolution=5';`,
  },
];

/**
 * Abstract base adapter showing how any live Indian broker feed plugs into the scanner engine.
 */
export abstract class BrokerFeedAdapter implements MarketDataAdapter {
  abstract readonly id: string;
  abstract readonly name: string;
  readonly mode = 'broker' as const;

  protected readonly bars = new Map<string, Map<Timeframe, Candle[]>>();

  abstract getUniverse(): StockMeta[];
  abstract connect(): Promise<void>;
  abstract disconnect(): Promise<void>;

  getCandles(symbol: string, timeframe: Timeframe, limit = 180): Candle[] {
    const tfMap = this.bars.get(symbol.toUpperCase());
    if (!tfMap) return [];
    const list = tfMap.get(timeframe) ?? [];
    return limit >= list.length ? list.slice() : list.slice(list.length - limit);
  }

  getStatus() {
    return {
      connected: false,
      lastBarTime: 0,
      message: 'Broker adapter blueprint ready — configure credentials to connect live feed',
    };
  }
}

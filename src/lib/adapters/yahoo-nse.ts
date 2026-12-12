import type { Candle, Timeframe } from '@/lib/smc/types';

export interface LiveCandleSeries {
  candles: Candle[];
  regularMarketPrice: number;
  previousClose: number;
  marketTimeSec: number;
  fetchedAt: number;
}

export const TIMEFRAME_YAHOO_PARAMS: Record<
  Timeframe,
  { interval: string; range: string }
> = {
  '1m': { interval: '1m', range: '1d' },
  '5m': { interval: '5m', range: '5d' },
  '15m': { interval: '15m', range: '5d' },
  '1h': { interval: '60m', range: '1mo' },
};

export const PRIORITY_NSE_SYMBOLS: readonly string[] = [
  'HDFCBANK',
  'ICICIBANK',
  'RELIANCE',
  'SBIN',
  'TCS',
  'INFY',
  'RECLTD',
  'BAJFINANCE',
  'TATAMOTORS',
  'AXISBANK',
  'KOTAKBANK',
  'LT',
  'ITC',
  'BHARTIARTL',
  'SUNPHARMA',
  'M&M',
  'NTPC',
  'ONGC',
  'PFC',
  'HCLTECH',
  'WIPRO',
  'MARUTI',
  'HINDUNILVR',
  'TATASTEEL',
  'ADANIENT',
  'ADANIPORTS',
  'POWERGRID',
  'COALINDIA',
  'JSWSTEEL',
  'BAJAJFINSV',
  'TITAN',
  'ULTRACEMCO',
  'ASIANPAINT',
  'TRENT',
  'HAL',
  'BEL',
];

const YAHOO_SYMBOL_OVERRIDES: Record<string, string> = {
  ZOMATO: 'ETERNAL',
  'MCDOWELL-N': 'UNITDSPR',
  'L&TFH': 'LTF',
};

const CACHE_TTL_MS = 8_000;

const cache = new Map<string, LiveCandleSeries>();
const inflight = new Map<string, Promise<LiveCandleSeries | null>>();

function round2(n: number): number {
  return Number(n.toFixed(2));
}

export function toYahooNseSymbol(symbol: string): string {
  const clean = symbol.trim().toUpperCase();
  const base = YAHOO_SYMBOL_OVERRIDES[clean] ?? clean;
  return encodeURIComponent(`${base}.NS`);
}

interface RawYahooChartResult {
  meta?: {
    regularMarketPrice?: unknown;
    previousClose?: unknown;
    chartPreviousClose?: unknown;
    regularMarketTime?: unknown;
  };
  timestamp?: unknown[];
  indicators?: {
    quote?: Array<{
      open?: unknown[];
      high?: unknown[];
      low?: unknown[];
      close?: unknown[];
      volume?: unknown[];
    }>;
  };
}

export function parseYahooChartResponse(
  json: unknown,
  limit = 180,
): LiveCandleSeries | null {
  if (!json || typeof json !== 'object') return null;
  const chart = (json as { chart?: { result?: RawYahooChartResult[] } }).chart;
  const result = Array.isArray(chart?.result) ? chart.result[0] : undefined;
  if (!result || !Array.isArray(result.timestamp)) return null;

  const quote = result.indicators?.quote?.[0];
  if (!quote) return null;

  const timestamps = result.timestamp;
  const opens = quote.open ?? [];
  const highs = quote.high ?? [];
  const lows = quote.low ?? [];
  const closes = quote.close ?? [];
  const volumes = quote.volume ?? [];

  const candles: Candle[] = [];
  let prevTime = -Infinity;

  for (let i = 0; i < timestamps.length; i++) {
    const t = Number(timestamps[i]);
    const o = Number(opens[i]);
    const h = Number(highs[i]);
    const l = Number(lows[i]);
    const c = Number(closes[i]);
    const vRaw = Number(volumes[i]);

    if (
      !Number.isFinite(t) ||
      !Number.isFinite(o) ||
      !Number.isFinite(h) ||
      !Number.isFinite(l) ||
      !Number.isFinite(c) ||
      o <= 0 ||
      h <= 0 ||
      l <= 0 ||
      c <= 0
    ) {
      continue;
    }

    const timeSec = Math.floor(t);
    if (timeSec <= prevTime) continue;
    prevTime = timeSec;

    const rOpen = round2(o);
    const rClose = round2(c);
    const rHigh = round2(Math.max(h, rOpen, rClose));
    const rLow = round2(Math.min(l, rOpen, rClose));
    const volume = Number.isFinite(vRaw) && vRaw >= 0 ? Math.round(vRaw) : 0;

    candles.push({
      time: timeSec,
      open: rOpen,
      high: rHigh,
      low: rLow,
      close: rClose,
      volume,
    });
  }

  if (candles.length === 0) return null;

  const trimmed = candles.length > limit ? candles.slice(candles.length - limit) : candles;
  const lastCandle = trimmed[trimmed.length - 1];

  const rawLivePrice = Number(result.meta?.regularMarketPrice);
  const regularMarketPrice =
    Number.isFinite(rawLivePrice) && rawLivePrice > 0
      ? round2(rawLivePrice)
      : lastCandle.close;

  // Merge regularMarketPrice cleanly into forming candle
  lastCandle.close = regularMarketPrice;
  lastCandle.high = round2(Math.max(lastCandle.high, regularMarketPrice));
  lastCandle.low = round2(Math.min(lastCandle.low, regularMarketPrice));

  const rawPrevClose = Number(
    result.meta?.chartPreviousClose ?? result.meta?.previousClose,
  );
  const previousClose =
    Number.isFinite(rawPrevClose) && rawPrevClose > 0
      ? round2(rawPrevClose)
      : trimmed[0].open;

  const rawMarketTime = Number(result.meta?.regularMarketTime);
  const marketTimeSec =
    Number.isFinite(rawMarketTime) && rawMarketTime > 0
      ? Math.floor(rawMarketTime)
      : lastCandle.time;

  return {
    candles: trimmed,
    regularMarketPrice,
    previousClose,
    marketTimeSec,
    fetchedAt: Date.now(),
  };
}

async function fetchFromHost(
  host: 'query1.finance.yahoo.com' | 'query2.finance.yahoo.com',
  yahooSym: string,
  interval: string,
  range: string,
  limit: number,
): Promise<LiveCandleSeries | null> {
  const url = `https://${host}/v8/finance/chart/${yahooSym}?interval=${interval}&range=${range}&includePrePost=false`;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'application/json',
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const json: unknown = await res.json();
    return parseYahooChartResponse(json, limit);
  } catch {
    return null;
  }
}

export async function fetchLiveNseCandles(
  symbol: string,
  timeframe: Timeframe,
  options: { forceRefresh?: boolean; limit?: number } = {},
): Promise<LiveCandleSeries | null> {
  const sym = symbol.trim().toUpperCase();
  const limit = options.limit ?? 180;
  const cacheKey = `${sym}:${timeframe}`;
  const now = Date.now();

  if (!options.forceRefresh) {
    const existing = cache.get(cacheKey);
    if (existing && now - existing.fetchedAt < CACHE_TTL_MS) {
      return existing;
    }
    const pending = inflight.get(cacheKey);
    if (pending) return pending;
  }

  const { interval, range } = TIMEFRAME_YAHOO_PARAMS[timeframe];
  const yahooSym = toYahooNseSymbol(sym);

  const task = (async (): Promise<LiveCandleSeries | null> => {
    const primary = await fetchFromHost(
      'query1.finance.yahoo.com',
      yahooSym,
      interval,
      range,
      limit,
    );
    const series =
      primary ??
      (await fetchFromHost(
        'query2.finance.yahoo.com',
        yahooSym,
        interval,
        range,
        limit,
      ));

    if (series) {
      cache.set(cacheKey, series);
      return series;
    }
    return cache.get(cacheKey) ?? null;
  })();

  inflight.set(cacheKey, task);
  try {
    return await task;
  } finally {
    if (inflight.get(cacheKey) === task) {
      inflight.delete(cacheKey);
    }
  }
}

export function clearLiveNseCacheForTests(): void {
  cache.clear();
  inflight.clear();
}

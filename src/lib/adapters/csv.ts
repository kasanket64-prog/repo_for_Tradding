import type { Candle } from '@/lib/smc/types';

function parseTimestampToUnixSec(raw: string): number {
  const trimmed = raw.trim().replace(/^["']|["']$/g, '');
  if (!trimmed) return Number.NaN;

  // Numeric epoch (seconds or milliseconds)
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    if (!Number.isFinite(num)) return Number.NaN;
    return num > 1e12 ? Math.floor(num / 1000) : Math.floor(num);
  }

  // Normalize "YYYY-MM-DD HH:mm:ss" -> ISO-friendly parse
  const normalized = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(trimmed)
    ? trimmed.replace(' ', 'T')
    : trimmed;

  const parsedMs = Date.parse(normalized);
  if (!Number.isFinite(parsedMs)) return Number.NaN;
  return Math.floor(parsedMs / 1000);
}

function findColumnIndex(headers: string[], aliases: string[]): number {
  for (const alias of aliases) {
    const idx = headers.indexOf(alias);
    if (idx !== -1) return idx;
  }
  return -1;
}

/**
 * Parses TradingView, Zerodha, or NSE OHLCV CSV strings into sorted, validated candles.
 */
export function parseOhlcvCsv(csvText: string): Candle[] {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new Error('CSV must include a header row and OHLCV candle rows.');
  }

  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  const headers = lines[0]
    .split(delimiter)
    .map((h) => h.trim().replace(/^["']|["']$/g, '').toLowerCase());

  const timeIdx = findColumnIndex(headers, ['time', 'timestamp', 'date', 'datetime']);
  const openIdx = findColumnIndex(headers, ['open', 'o']);
  const highIdx = findColumnIndex(headers, ['high', 'h']);
  const lowIdx = findColumnIndex(headers, ['low', 'l']);
  const closeIdx = findColumnIndex(headers, ['close', 'c', 'ltp']);
  const volIdx = findColumnIndex(headers, ['volume', 'vol', 'v']);

  if (timeIdx === -1 || openIdx === -1 || highIdx === -1 || lowIdx === -1 || closeIdx === -1) {
    throw new Error(
      'Missing required columns. Expected headers including time/date, open, high, low, close.',
    );
  }

  const byTime = new Map<number, Candle>();

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(delimiter).map((c) => c.trim().replace(/^["']|["']$/g, ''));
    if (cols.length <= Math.max(timeIdx, openIdx, highIdx, lowIdx, closeIdx)) {
      continue;
    }

    const time = parseTimestampToUnixSec(cols[timeIdx]);
    const open = Number(cols[openIdx]);
    const high = Number(cols[highIdx]);
    const low = Number(cols[lowIdx]);
    const close = Number(cols[closeIdx]);
    const volume = volIdx !== -1 ? Number(cols[volIdx]) : 10000;

    if (
      !Number.isFinite(time) ||
      !Number.isFinite(open) ||
      !Number.isFinite(high) ||
      !Number.isFinite(low) ||
      !Number.isFinite(close) ||
      open <= 0 ||
      high <= 0 ||
      low <= 0 ||
      close <= 0
    ) {
      throw new Error(`Invalid numeric OHLCV value on line ${i + 1}.`);
    }

    if (high < Math.max(open, close) || low > Math.min(open, close)) {
      throw new Error(
        `Inconsistent candle bounds on line ${i + 1}: high must be >= max(open, close) and low <= min(open, close).`,
      );
    }

    byTime.set(time, {
      time,
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(close.toFixed(2)),
      volume: Number.isFinite(volume) && volume >= 0 ? Math.round(volume) : 10000,
    });
  }

  const candles = Array.from(byTime.values()).sort((a, b) => a.time - b.time);
  if (candles.length < 20) {
    throw new Error(
      `Found only ${candles.length} valid unique candles. Provide at least 20 OHLCV bars for reliable SMC analysis.`,
    );
  }

  return candles;
}

function buildSampleCsv(): string {
  const rows: string[] = ['time,open,high,low,close,volume'];
  const startSec = 1796269500; // 09:15 IST bar baseline
  let price = 2480.0;
  for (let i = 0; i < 90; i++) {
    const t = startSec + i * 300;
    const open = price;
    let close = open;
    let high = open + 3;
    let low = open - 3;
    let vol = 42000;

    if (i >= 18 && i <= 34) {
      // Equal lows liquidity band near ~2476
      close = 2478 + ((i % 3) - 1) * 1.4;
      high = Math.max(open, close) + 2.2;
      low = Math.min(open, close) - (i % 4 === 0 ? 3.5 : 1.8);
      vol = 36000;
    } else if (i === 36) {
      // Sell-side liquidity sweep
      close = 2479.5;
      high = 2481.0;
      low = 2469.5;
      vol = 89000;
    } else if (i === 38) {
      // Last opposing bearish candle (Bullish OB zone)
      close = open - 4.8;
      high = open + 1.2;
      low = close - 1.4;
      vol = 68000;
    } else if (i >= 39 && i <= 42) {
      // Institutional bullish displacement + FVG + BOS
      close = open + (i === 39 ? 14.5 : 9.8);
      high = close + 1.4;
      low = open - 0.6;
      vol = i === 39 ? 148000 : 112000;
    } else if (i >= 80) {
      // Controlled pullback back toward the Bullish OB around 2473-2481
      close = open - 3.6;
      high = open + 1.1;
      low = close - 1.3;
      vol = 51000;
    } else {
      const drift = i < 18 ? -0.3 : i < 70 ? 1.1 : -1.4;
      const swing = Math.sin(i * 0.7) * 2.4;
      close = open + drift + swing;
      high = Math.max(open, close) + 2.1;
      low = Math.min(open, close) - 2.1;
    }

    high = Math.max(high, open, close);
    low = Math.min(low, open, close);
    rows.push(
      `${t},${open.toFixed(2)},${high.toFixed(2)},${low.toFixed(2)},${close.toFixed(2)},${vol}`,
    );
    price = close;
  }
  return rows.join('\n');
}

export const SAMPLE_NSE_CSV = buildSampleCsv();

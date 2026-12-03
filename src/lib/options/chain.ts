import type { StockMeta } from '@/lib/smc/types';
import {
  getNseStrikeStep,
  getUpcomingNseExpiries,
  priceOptionWithGreeks,
} from './black-scholes';
import type {
  OptionChainResponse,
  OptionChainRow,
  OptionExpiryInfo,
  OptionLeg,
  OptionType,
  SpreadQuality,
} from './types';

export interface OptionChainAdapter {
  readonly id: string;
  readonly name: string;
  readonly mode: 'simulated' | 'broker';
  getOptionChain(
    meta: StockMeta,
    spotPrice: number,
    rvol: number,
    requestedExpiry?: string,
  ): OptionChainResponse;
}

function hashKey(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function unitRand(seed: number): number {
  const x = Math.sin(seed * 0.0001 + 1.234) * 10000;
  return x - Math.floor(x);
}

function snapTick(val: number, tick = 0.05): number {
  return Number(Math.max(tick, Math.round(val / tick) * tick).toFixed(2));
}

function buildOptionLeg(
  meta: StockMeta,
  spotPrice: number,
  rvol: number,
  strike: number,
  offset: number,
  expiry: OptionExpiryInfo,
  optionType: OptionType,
  quoteTimestamp: number,
): OptionLeg {
  const baseIv = Math.max(
    0.16,
    Math.min(0.62, meta.volatility * 14.5 + (rvol - 1) * 0.03),
  );
  const moneynessPct = Math.abs(strike - spotPrice) / Math.max(1, spotPrice);
  const putSkew = optionType === 'PE' && strike < spotPrice ? 0.025 : 0;
  const iv = Math.min(0.85, baseIv + moneynessPct * 0.45 + putSkew);

  const timeYears = Math.max(1, expiry.dte) / 365;
  const priced = priceOptionWithGreeks({
    spot: spotPrice,
    strike,
    timeYears,
    rate: 0.065,
    iv,
    type: optionType,
  });

  // Realistic spread model: tight near ATM, wider for deep OTM/ITM or cheap premiums
  const seed = hashKey(`${meta.symbol}:${expiry.date}:${strike}:${optionType}`);
  const jitter = 0.85 + unitRand(seed) * 0.35;
  const baseSpreadPct =
    0.0045 +
    Math.abs(offset) * 0.0042 +
    (priced.price < 15 ? 0.015 : 0);
  const halfSpread = Math.max(0.05, (priced.price * baseSpreadPct * jitter) / 2);

  const bid = snapTick(Math.max(0.05, priced.price - halfSpread));
  const ltp = snapTick(Math.max(bid, priced.price));
  const ask = snapTick(Math.max(ltp + 0.05, priced.price + halfSpread));

  const spreadAbs = Number((ask - bid).toFixed(2));
  const spreadPct = Number(((spreadAbs / Math.max(0.05, ltp)) * 100).toFixed(2));
  const spreadQuality: SpreadQuality =
    spreadPct < 1.1 ? 'tight' : spreadPct <= 2.4 ? 'moderate' : 'wide';

  // Deterministic OI & intraday volume peaking near ATM & round strikes
  const distDecay = Math.exp(-0.18 * offset * offset);
  const oiLots = Math.max(
    18,
    Math.round((420 + unitRand(seed + 7) * 900) * distDecay * (optionType === 'CE' ? 1.05 : 0.95)),
  );
  const openInterest = oiLots * meta.lotSize;
  const volume = Math.max(
    meta.lotSize,
    Math.round(openInterest * (0.25 + unitRand(seed + 13) * 0.65) * Math.max(0.5, rvol)),
  );
  const oiChangePct = (unitRand(seed + 29) - 0.32) * 0.18;
  const oiChange = Math.round((openInterest * oiChangePct) / meta.lotSize) * meta.lotSize;

  const expShort = expiry.label.replace(' ', '');
  const contractSymbol = `${meta.symbol} ${expShort} ${strike} ${optionType}`;

  return {
    contractSymbol,
    optionType,
    strike,
    expiry: expiry.date,
    expiryLabel: expiry.label,
    daysToExpiry: expiry.dte,
    bid,
    ask,
    ltp,
    spreadAbs,
    spreadPct,
    spreadQuality,
    volume,
    openInterest,
    oiChange,
    greeks: {
      delta: priced.delta,
      gamma: priced.gamma,
      theta: priced.theta,
      vega: priced.vega,
      ivPct: priced.ivPct,
    },
    quoteTimestamp,
  };
}

/**
 * Simulated NSE F&O option chain adapter generating Calls/Puts with Black-Scholes Greeks & bid/ask spreads.
 */
export class SimulatedOptionChainAdapter implements OptionChainAdapter {
  readonly id = 'simulated-nse-option-chain';
  readonly name = 'NSE F&O Simulated Chain';
  readonly mode = 'simulated' as const;

  getOptionChain(
    meta: StockMeta,
    spotPrice: number,
    rvol: number,
    requestedExpiry?: string,
  ): OptionChainResponse {
    const quoteTimestamp = Date.now();
    const expiries = getUpcomingNseExpiries(quoteTimestamp);
    const selectedExpiry =
      expiries.find((e) => e.date === requestedExpiry) ?? expiries[0];

    const strikeStep = getNseStrikeStep(spotPrice);
    const atmStrike = Number(
      (Math.round(spotPrice / strikeStep) * strikeStep).toFixed(2),
    );

    const rows: OptionChainRow[] = [];
    for (let offset = -6; offset <= 6; offset++) {
      const strike = Number(
        Math.max(strikeStep, atmStrike + offset * strikeStep).toFixed(2),
      );
      rows.push({
        strike,
        isAtm: offset === 0,
        call: buildOptionLeg(
          meta,
          spotPrice,
          rvol,
          strike,
          offset,
          selectedExpiry,
          'CE',
          quoteTimestamp,
        ),
        put: buildOptionLeg(
          meta,
          spotPrice,
          rvol,
          strike,
          offset,
          selectedExpiry,
          'PE',
          quoteTimestamp,
        ),
      });
    }

    return {
      symbol: meta.symbol,
      spotPrice: Number(spotPrice.toFixed(2)),
      lotSize: meta.lotSize,
      strikeStep,
      atmStrike,
      expiries,
      selectedExpiry,
      rows,
      quoteTimestamp,
      sourceMode: this.mode,
      sourceName: this.name,
    };
  }
}

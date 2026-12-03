import type { OptionExpiryInfo, OptionGreeks, OptionType } from './types';

export function normPdf(x: number): number {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

/**
 * Standard normal cumulative distribution function (Abramowitz & Stegun 7.1.26).
 */
export function normCdf(x: number): number {
  if (x < 0) return 1 - normCdf(-x);
  const t = 1 / (1 + 0.2316419 * x);
  const poly =
    t *
    (0.31938153 +
      t *
        (-0.356563782 +
          t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return 1 - normPdf(x) * poly;
}

export function priceOptionWithGreeks(params: {
  spot: number;
  strike: number;
  timeYears: number;
  rate?: number;
  iv: number;
  type: OptionType;
}): { price: number } & OptionGreeks {
  const S = Math.max(0.05, params.spot);
  const K = Math.max(0.05, params.strike);
  const T = Math.max(1 / (365 * 24), params.timeYears);
  const r = params.rate ?? 0.065;
  const sigma = Math.max(0.05, params.iv);
  const sqrtT = Math.sqrt(T);

  const d1 = (Math.log(S / K) + (r + 0.5 * sigma * sigma) * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;
  const disc = Math.exp(-r * T);

  let price: number;
  let delta: number;
  let thetaAnnual: number;

  if (params.type === 'CE') {
    price = S * normCdf(d1) - K * disc * normCdf(d2);
    delta = normCdf(d1);
    thetaAnnual =
      -(S * normPdf(d1) * sigma) / (2 * sqrtT) - r * K * disc * normCdf(d2);
  } else {
    price = K * disc * normCdf(-d2) - S * normCdf(-d1);
    delta = normCdf(d1) - 1;
    thetaAnnual =
      -(S * normPdf(d1) * sigma) / (2 * sqrtT) + r * K * disc * normCdf(-d2);
  }

  const gamma = normPdf(d1) / (S * sigma * sqrtT);
  const vega = (S * normPdf(d1) * sqrtT) / 100;
  const theta = thetaAnnual / 365;

  return {
    price: Number(Math.max(0.05, price).toFixed(2)),
    delta: Number(delta.toFixed(3)),
    gamma: Number(gamma.toFixed(4)),
    theta: Number(theta.toFixed(2)),
    vega: Number(vega.toFixed(2)),
    ivPct: Number((sigma * 100).toFixed(2)),
  };
}

/**
 * Returns authentic NSE F&O strike step size based on underlying stock price.
 */
export function getNseStrikeStep(spot: number): number {
  if (spot < 50) return 2.5;
  if (spot < 150) return 5;
  if (spot < 500) return 10;
  if (spot < 1000) return 20;
  if (spot < 2500) return 50;
  if (spot < 6000) return 100;
  if (spot < 15000) return 200;
  return 500;
}

const MONTH_SHORT = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
];

function getLastThursdayUtc(year: number, monthIndex: number): Date {
  // Last day of monthIndex in UTC
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0, 10, 0, 0)); // 10:00 UTC == 15:30 IST
  const dayOfWeek = lastDay.getUTCDay(); // 0=Sun..4=Thu..6=Sat
  const offsetToThu = (dayOfWeek - 4 + 7) % 7;
  lastDay.setUTCDate(lastDay.getUTCDate() - offsetToThu);
  return lastDay;
}

/**
 * Returns the next 3 upcoming monthly last-Thursday NSE expiries with DTE >= 1.
 */
export function getUpcomingNseExpiries(nowMs = Date.now()): OptionExpiryInfo[] {
  const now = new Date(nowMs);
  let year = now.getUTCFullYear();
  let month = now.getUTCMonth();

  const expiries: OptionExpiryInfo[] = [];

  for (let attempt = 0; attempt < 6 && expiries.length < 3; attempt++) {
    const expiryDate = getLastThursdayUtc(year, month);
    const diffMs = expiryDate.getTime() - nowMs;
    const dte = Math.ceil(diffMs / 86_400_000);
    if (dte >= 1) {
      const yyyy = expiryDate.getUTCFullYear();
      const mm = String(expiryDate.getUTCMonth() + 1).padStart(2, '0');
      const dd = String(expiryDate.getUTCDate()).padStart(2, '0');
      const mLabel = MONTH_SHORT[expiryDate.getUTCMonth()];
      expiries.push({
        date: `${yyyy}-${mm}-${dd}`,
        label: `${dd} ${mLabel}`,
        dte,
      });
    }
    month++;
    if (month > 11) {
      month = 0;
      year++;
    }
  }

  return expiries;
}

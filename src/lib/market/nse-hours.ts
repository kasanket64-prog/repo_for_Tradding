export type NseSessionState = 'PRE_OPEN' | 'OPEN' | 'POST_CLOSE' | 'CLOSED';

export interface NseSessionStatus {
  session: NseSessionState;
  label: string;
  isLiveTradingHours: boolean;
  istTimeLabel: string;
  istDateIso: string;
  nextEventNote: string;
}

// Reference NSE equity derivatives trading holidays (2026)
export const NSE_HOLIDAYS_2026: readonly string[] = [
  '2026-01-26',
  '2026-03-03',
  '2026-03-26',
  '2026-03-31',
  '2026-04-03',
  '2026-04-14',
  '2026-05-01',
  '2026-05-28',
  '2026-06-26',
  '2026-09-14',
  '2026-10-02',
  '2026-10-20',
  '2026-11-10',
  '2026-11-24',
  '2026-12-25',
];

const IST_OFFSET_MS = 330 * 60 * 1000; // UTC+05:30

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Computes current NSE Equity/F&O trading session in IST (09:15 - 15:30 IST Mon-Fri)
 * deterministically regardless of host OS timezone.
 */
export function getNseSessionStatus(nowMs = Date.now()): NseSessionStatus {
  const ist = new Date(nowMs + IST_OFFSET_MS);
  const year = ist.getUTCFullYear();
  const month = pad2(ist.getUTCMonth() + 1);
  const date = pad2(ist.getUTCDate());
  const hh = ist.getUTCHours();
  const mm = ist.getUTCMinutes();
  const ss = ist.getUTCSeconds();
  const day = ist.getUTCDay(); // 0 = Sun, 6 = Sat

  const istDateIso = `${year}-${month}-${date}`;
  const istTimeLabel = `${pad2(hh)}:${pad2(mm)}:${pad2(ss)} IST`;

  if (day === 0 || day === 6) {
    return {
      session: 'CLOSED',
      label: 'WEEKEND CLOSED',
      isLiveTradingHours: false,
      istTimeLabel,
      istDateIso,
      nextEventNote: 'NSE reopens Monday 09:15 IST',
    };
  }

  if (NSE_HOLIDAYS_2026.includes(istDateIso)) {
    return {
      session: 'CLOSED',
      label: 'NSE HOLIDAY',
      isLiveTradingHours: false,
      istTimeLabel,
      istDateIso,
      nextEventNote: 'Exchange holiday — live cash & F&O markets closed',
    };
  }

  const mins = hh * 60 + mm;

  if (mins >= 9 * 60 && mins < 9 * 60 + 15) {
    return {
      session: 'PRE_OPEN',
      label: 'PRE-OPEN',
      isLiveTradingHours: false,
      istTimeLabel,
      istDateIso,
      nextEventNote: 'Normal F&O trading starts at 09:15 IST',
    };
  }

  if (mins >= 9 * 60 + 15 && mins < 15 * 60 + 30) {
    return {
      session: 'OPEN',
      label: 'NSE OPEN',
      isLiveTradingHours: true,
      istTimeLabel,
      istDateIso,
      nextEventNote: 'Continuous market open until 15:30 IST',
    };
  }

  if (mins >= 15 * 60 + 30 && mins < 16 * 60) {
    return {
      session: 'POST_CLOSE',
      label: 'POST-CLOSE',
      isLiveTradingHours: false,
      istTimeLabel,
      istDateIso,
      nextEventNote: 'Post-close session — regular F&O closed at 15:30 IST',
    };
  }

  return {
    session: 'CLOSED',
    label: 'AFTER HOURS',
    isLiveTradingHours: false,
    istTimeLabel,
    istDateIso,
    nextEventNote:
      mins < 9 * 60
        ? 'Pre-open begins at 09:00 IST today'
        : 'Next NSE session starts 09:00 IST next trading day',
  };
}

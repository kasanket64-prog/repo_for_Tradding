import type { ScanMeta } from '@/lib/smc/types';

export type FeedHealthState = 'connected' | 'paused' | 'stale' | 'disconnected';

export interface FeedStatusInfo {
  sourceBadge: string;
  stateLabel: string;
  state: FeedHealthState;
  isSimulated: boolean;
  lastUpdatedLabel: string;
  alertsHeading: string;
  cadenceLabel: string;
}

export function getFeedStatus(
  scanMeta: ScanMeta | null,
  sseConnected: boolean,
  nowMs = Date.now(),
): FeedStatusInfo {
  const mode = scanMeta?.adapterMode ?? 'simulated';
  const isSimulated = mode === 'simulated';
  const cadence = scanMeta?.cadence ?? 'fast15s';

  const sourceBadge =
    mode === 'simulated'
      ? 'SIMULATION'
      : mode === 'csv'
        ? 'CSV'
        : `LIVE · ${scanMeta?.adapterName ?? 'Broker'}`;

  let state: FeedHealthState;
  if (cadence === 'paused') {
    state = 'paused';
  } else if (!sseConnected) {
    state = 'disconnected';
  } else {
    const staleThresholdMs = cadence === 'fast15s' ? 45_000 : 150_000;
    if (scanMeta && nowMs - scanMeta.lastUpdatedAt > staleThresholdMs) {
      state = 'stale';
    } else {
      state = 'connected';
    }
  }

  const stateLabel =
    state === 'paused'
      ? 'PAUSED'
      : state === 'disconnected'
        ? 'DISCONNECTED'
        : state === 'stale'
          ? 'STALE'
          : isSimulated
            ? 'SIM ACTIVE'
            : 'LIVE';

  const cadenceLabel =
    cadence === 'paused'
      ? 'Paused'
      : cadence === 'standard60s'
        ? '60s Bar'
        : isSimulated
          ? '15s Sim'
          : '15s Live';

  const alertsHeading = isSimulated
    ? 'Simulated Institutional Feed'
    : mode === 'csv'
      ? 'CSV Institutional Feed'
      : `Live · ${scanMeta?.adapterName ?? 'Broker'} Feed`;

  const lastUpdatedLabel = scanMeta
    ? new Date(scanMeta.lastUpdatedAt).toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      })
    : '--:--:--';

  return {
    sourceBadge,
    stateLabel,
    state,
    isSimulated,
    lastUpdatedLabel,
    alertsHeading,
    cadenceLabel,
  };
}

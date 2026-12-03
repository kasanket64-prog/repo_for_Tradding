import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ScanMeta } from '@/lib/smc/types';
import { getFeedStatus } from '../feed-status';

describe('getFeedStatus', () => {
  const baseNow = 1796320000000;

  it('labels simulated feeds distinctly from broker live feeds', () => {
    const simMeta: ScanMeta = {
      lastScanMs: 25,
      scanCount: 5,
      lastUpdatedAt: baseNow - 5_000,
      cadence: 'fast15s',
      adapterName: 'NSE F&O Simulated Feed',
      adapterMode: 'simulated',
    };

    const simStatus = getFeedStatus(simMeta, true, baseNow);
    assert.equal(simStatus.isSimulated, true);
    assert.equal(simStatus.sourceBadge, 'SIMULATION');
    assert.equal(simStatus.state, 'connected');
    assert.equal(simStatus.stateLabel, 'SIM ACTIVE');
    assert.equal(simStatus.alertsHeading, 'Simulated Institutional Feed');
    assert.equal(simStatus.cadenceLabel, '15s Sim');

    const brokerMeta: ScanMeta = {
      ...simMeta,
      adapterName: 'Zerodha Kite',
      adapterMode: 'broker',
    };
    const brokerStatus = getFeedStatus(brokerMeta, true, baseNow);
    assert.equal(brokerStatus.isSimulated, false);
    assert.equal(brokerStatus.sourceBadge, 'LIVE · Zerodha Kite');
    assert.equal(brokerStatus.stateLabel, 'LIVE');
    assert.equal(brokerStatus.alertsHeading, 'Live · Zerodha Kite Feed');
    assert.equal(brokerStatus.cadenceLabel, '15s Live');
  });

  it('reports paused, disconnected, and stale feed health states accurately', () => {
    const meta: ScanMeta = {
      lastScanMs: 20,
      scanCount: 2,
      lastUpdatedAt: baseNow - 60_000,
      cadence: 'fast15s',
      adapterName: 'DhanHQ',
      adapterMode: 'broker',
    };

    // Stale when > 45s old on fast15s
    const stale = getFeedStatus(meta, true, baseNow);
    assert.equal(stale.state, 'stale');
    assert.equal(stale.stateLabel, 'STALE');

    // Disconnected when SSE drops
    const disconnected = getFeedStatus(meta, false, baseNow);
    assert.equal(disconnected.state, 'disconnected');
    assert.equal(disconnected.stateLabel, 'DISCONNECTED');

    // Paused takes precedence when cadence is paused
    const paused = getFeedStatus({ ...meta, cadence: 'paused' }, false, baseNow);
    assert.equal(paused.state, 'paused');
    assert.equal(paused.stateLabel, 'PAUSED');
  });
});

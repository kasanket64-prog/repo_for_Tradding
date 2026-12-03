import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SimulatedNseFnoAdapter } from '@/lib/adapters/simulator';
import {
  dispatchAlert,
  evaluateAlertRules,
  formatAlertMessage,
  validateTelegramChatId,
  validateWebhookUrl,
} from '@/lib/alerts/dispatcher';
import { hashPassword } from '@/lib/auth/session';
import {
  createAlertRule,
  createUser,
  deleteAlertRule,
  insertAlertDelivery,
  listAlertDeliveriesByUser,
  listAlertRulesByUser,
  toggleAlertRule,
} from '@/lib/db/repositories';
import { getDb } from '@/lib/db/sqlite';
import { analyzeSmc } from '@/lib/smc/detector';
import { buildBoardRow } from '@/lib/smc/scoring';

describe('Alert Dispatcher, SSRF Security & SQLite Alert Rules', () => {
  it('blocks insecure and private/SSRF webhook URLs while allowing safe HTTPS URLs', () => {
    assert.equal(validateWebhookUrl('http://hooks.example.com/ob').valid, false);
    assert.equal(validateWebhookUrl('https://localhost/hook').valid, false);
    assert.equal(validateWebhookUrl('https://127.0.0.1/hook').valid, false);
    assert.equal(validateWebhookUrl('https://169.254.169.254/latest/meta-data').valid, false);
    assert.equal(validateWebhookUrl('https://192.168.1.10/webhook').valid, false);
    assert.equal(validateWebhookUrl('https://10.0.0.5/webhook').valid, false);
    assert.equal(validateWebhookUrl('https://172.16.0.2/webhook').valid, false);
    assert.equal(validateWebhookUrl('https://mybox.local/webhook').valid, false);

    assert.equal(validateWebhookUrl('https://hooks.example.com/orderblock').valid, true);
  });

  it('validates Telegram numeric chat IDs including negative group IDs', () => {
    assert.equal(validateTelegramChatId('123456789'), true);
    assert.equal(validateTelegramChatId('-1001234567890'), true);
    assert.equal(validateTelegramChatId('abc'), false);
    assert.equal(validateTelegramChatId('12'), false);
  });

  it('evaluates rules against board rows, formats compliant messages, and manages SQLite alerts', async () => {
    const db = getDb(':memory:');
    try {
      const user = createUser(db, {
        email: 'alerts@example.com',
        name: 'Alerts User',
        passwordHash: hashPassword('StrongPass!2026'),
      });

      const inAppRule = createAlertRule(db, {
        userId: user.id,
        symbol: 'ALL',
        timeframe: '5m',
        eventKind: 'ANY',
        direction: 'all',
        minStrength: 40,
        channel: 'in_app',
        destination: 'In-App Feed',
      });

      const tgRule = createAlertRule(db, {
        userId: user.id,
        symbol: 'RECLTD',
        timeframe: '5m',
        eventKind: 'ANY',
        direction: 'all',
        minStrength: 40,
        channel: 'telegram',
        destination: '123456789',
      });

      const whRule = createAlertRule(db, {
        userId: user.id,
        symbol: 'RECLTD',
        timeframe: '5m',
        eventKind: 'ANY',
        direction: 'all',
        minStrength: 40,
        channel: 'webhook',
        destination: 'https://hooks.example.com/ob',
      });

      assert.equal(listAlertRulesByUser(db, user.id).length, 3);

      const toggled = toggleAlertRule(db, user.id, tgRule.id, false);
      assert.equal(toggled?.enabled, false);
      toggleAlertRule(db, user.id, tgRule.id, true);

      const adapter = new SimulatedNseFnoAdapter(180);
      const recltdMeta = adapter.getMeta('RECLTD')!;
      const candles = adapter.getCandles('RECLTD', '5m', 180);
      const analysis = analyzeSmc(candles, undefined, '5m');
      const row = buildBoardRow(recltdMeta, candles, analysis, '5m');

      const matches = evaluateAlertRules([inAppRule, tgRule], [row], '5m');
      assert.ok(matches.length >= 2);

      const msg = formatAlertMessage(tgRule, row, matches[0].eventKind, true);
      assert.equal(msg.includes('[SIMULATION]'), true);
      assert.equal(msg.includes('Not SEBI advice'), true);

      const inAppRes = await dispatchAlert(inAppRule, msg, {});
      assert.equal(inAppRes.status, 'DELIVERED');

      const tgDry = await dispatchAlert(tgRule, msg, {});
      assert.equal(tgDry.status, 'SIMULATED_DRY_RUN');

      const whDry = await dispatchAlert(whRule, msg, {});
      assert.equal(whDry.status, 'SIMULATED_DRY_RUN');

      insertAlertDelivery(db, {
        ruleId: tgRule.id,
        userId: user.id,
        symbol: 'RECLTD',
        eventKind: 'OB_SETUP',
        channel: 'telegram',
        status: tgDry.status,
        message: msg,
      });

      const deliveries = listAlertDeliveriesByUser(db, user.id);
      assert.equal(deliveries.length, 1);
      assert.equal(deliveries[0].status, 'SIMULATED_DRY_RUN');

      assert.equal(deleteAlertRule(db, user.id, whRule.id), true);
      assert.equal(listAlertRulesByUser(db, user.id).length, 2);
    } finally {
      db.close();
    }
  });
});

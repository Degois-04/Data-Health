import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRealFinancials,
  computeRealHealthMetrics,
  formatBytes,
  formatUsd,
} from './adminMetrics';
import { UserProfile } from '../types/data';

test('returns zero financials and zero storage metrics when no users or sessions exist', () => {
  const fin = computeRealFinancials([]);
  assert.deepEqual(fin, { daily: 0, monthly: 0, yearly: 0, activePaidCount: 0 });
  assert.equal(formatUsd(fin.monthly), '$0');

  const health = computeRealHealthMetrics({
    sessions: [],
    users: [],
    auditEvents: [],
    deletionRequests: [],
    hostingPlatform: 'firebase',
  });
  assert.equal(health.avgHealthScore, 0);
  assert.equal(health.successRatePct, 0);
  assert.equal(health.totalUsedBytes, 0);
  assert.equal(health.formattedTotalUsed, '0 B');
  assert.equal(health.formattedQuota, '500 GB');
  assert.ok(health.rows.every((r) => r.formattedSize === '0 B'));
});

test('computes real financials strictly from active paid subscription plans', () => {
  const users: UserProfile[] = [
    {
      uid: 'u1',
      email: 'free@example.com',
      displayName: 'Free User',
      role: 'user',
      plan: 'free',
      billingCycle: 'monthly',
      planStatus: 'active',
      ageConfirmed: true,
      marketingOptIn: false,
    },
    {
      uid: 'u2',
      email: 'starter@example.com',
      displayName: 'Starter Monthly',
      role: 'user',
      plan: 'starter',
      billingCycle: 'monthly',
      planStatus: 'active',
      ageConfirmed: true,
      marketingOptIn: false,
    },
    {
      uid: 'u3',
      email: 'master@example.com',
      displayName: 'Master Annual',
      role: 'admin',
      plan: 'master',
      billingCycle: 'annual',
      planStatus: 'active',
      ageConfirmed: true,
      marketingOptIn: false,
    },
    {
      uid: 'u4',
      email: 'canceled@example.com',
      displayName: 'Canceled Medium',
      role: 'user',
      plan: 'medium',
      billingCycle: 'monthly',
      planStatus: 'canceled',
      ageConfirmed: true,
      marketingOptIn: false,
    },
  ];

  const fin = computeRealFinancials(users);
  assert.equal(fin.activePaidCount, 2);
  assert.equal(fin.monthly, 118); // 19 + 99
  assert.equal(fin.yearly, 1416); // 118 * 12
  assert.equal(fin.daily, 3.93);
});

test('computes real average health score, success rate, and exact bytes', () => {
  const health = computeRealHealthMetrics({
    sessions: [
      {
        id: 's1',
        ownerId: 'u1',
        fileName: 'sales.csv',
        sheetName: 'Sheet1',
        inputRows: 100,
        cleanRows: 95,
        excludedRows: 5,
        healthScore: 92,
        expiresAtIso: '2026-12-30T00:00:00.000Z',
        updatedAt: '2026-12-26T00:00:00.000Z',
      },
      {
        id: 's2',
        ownerId: 'u2',
        fileName: 'ledger.xlsx',
        sheetName: 'Main',
        inputRows: 50,
        cleanRows: 50,
        excludedRows: 0,
        healthScore: 98,
        expiresAtIso: '2026-12-30T00:00:00.000Z',
        updatedAt: '2026-12-26T00:00:00.000Z',
      },
    ],
    users: [],
    auditEvents: [],
    deletionRequests: [],
    hostingPlatform: 'aws',
    activeWorkbookBytes: 2048,
  });

  assert.equal(health.avgHealthScore, 95);
  assert.equal(health.successRatePct, 100);
  assert.equal(health.formattedQuota, '1 TB');
  assert.ok(health.totalUsedBytes > 2048);
  assert.equal(formatBytes(2048), '2.0 KB');
});

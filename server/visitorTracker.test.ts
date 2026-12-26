import test from 'node:test';
import assert from 'node:assert/strict';
import { VisitorTracker } from './visitorTracker';

test('VisitorTracker starts strictly at zeros when no real visits occurred', () => {
  const tracker = new VisitorTracker();
  const stats = tracker.getStats(Date.UTC(2026, 11, 26));
  assert.deepEqual(stats, {
    todayUnique: 0,
    monthlyUnique: 0,
    pageViewsToday: 0,
    totalPageViews: 0,
    bounceRatePct: 0,
    bounceRate: '0%',
  });
});

test('VisitorTracker tracks unique visitors, views, and bounce rate accurately', () => {
  const tracker = new VisitorTracker();
  const now = Date.UTC(2026, 11, 26, 10, 0, 0);

  // Visitor A opens 2 pages in session 1 (not a bounce)
  tracker.recordVisit('vis_a', 'ses_1', now);
  tracker.recordVisit('vis_a', 'ses_1', now + 1000);
  // Visitor B opens 1 page in session 2 (bounce)
  tracker.recordVisit('vis_b', 'ses_2', now + 2000);

  const stats = tracker.getStats(now);
  assert.equal(stats.todayUnique, 2);
  assert.equal(stats.monthlyUnique, 2);
  assert.equal(stats.pageViewsToday, 3);
  assert.equal(stats.totalPageViews, 3);
  assert.equal(stats.bounceRatePct, 50);
  assert.equal(stats.bounceRate, '50%');
});

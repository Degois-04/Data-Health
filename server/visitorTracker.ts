export interface VisitorStatsSnapshot {
  todayUnique: number;
  monthlyUnique: number;
  pageViewsToday: number;
  totalPageViews: number;
  bounceRatePct: number;
  bounceRate: string;
}

interface DayRollup {
  uniqueVisitors: Set<string>;
  pageViews: number;
}

export class VisitorTracker {
  private readonly days = new Map<string, DayRollup>();
  private readonly months = new Map<string, Set<string>>();
  private readonly sessionViewCounts = new Map<string, number>();
  private totalPageViews = 0;

  recordVisit(visitorId: string, sessionId: string, nowMs = Date.now()): void {
    const cleanVisitor = visitorId.trim();
    const cleanSession = sessionId.trim();
    if (!cleanVisitor || !cleanSession) return;

    const d = new Date(nowMs);
    const dayKey = d.toISOString().slice(0, 10);
    const monthKey = dayKey.slice(0, 7);

    let day = this.days.get(dayKey);
    if (!day) {
      day = { uniqueVisitors: new Set<string>(), pageViews: 0 };
      this.days.set(dayKey, day);
    }
    day.uniqueVisitors.add(cleanVisitor);
    day.pageViews += 1;

    let month = this.months.get(monthKey);
    if (!month) {
      month = new Set<string>();
      this.months.set(monthKey, month);
    }
    month.add(cleanVisitor);

    this.sessionViewCounts.set(cleanSession, (this.sessionViewCounts.get(cleanSession) ?? 0) + 1);
    this.totalPageViews += 1;
  }

  getStats(nowMs = Date.now()): VisitorStatsSnapshot {
    const dayKey = new Date(nowMs).toISOString().slice(0, 10);
    const monthKey = dayKey.slice(0, 7);

    const day = this.days.get(dayKey);
    const month = this.months.get(monthKey);
    const totalSessions = this.sessionViewCounts.size;

    let singleViewSessions = 0;
    for (const count of this.sessionViewCounts.values()) {
      if (count === 1) singleViewSessions += 1;
    }

    const bounceRatePct =
      totalSessions > 0 ? Math.round((singleViewSessions / totalSessions) * 1000) / 10 : 0;

    return {
      todayUnique: day?.uniqueVisitors.size ?? 0,
      monthlyUnique: month?.size ?? 0,
      pageViewsToday: day?.pageViews ?? 0,
      totalPageViews: this.totalPageViews,
      bounceRatePct,
      bounceRate: `${bounceRatePct}%`,
    };
  }
}

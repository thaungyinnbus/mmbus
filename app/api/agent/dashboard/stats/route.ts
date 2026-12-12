import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth-server';
import { isDatabaseConfigured, pool } from '@/lib/db';
import { requireAgentAccess } from '@/lib/rbac';
import { metric } from '@vercel/functions';
import { AGENT_DASHBOARD_STATS_SQL, AGENT_RECENT_BOOKINGS_SQL } from '@/lib/dashboard-queries';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!isDatabaseConfigured()) return NextResponse.json({ error: 'DATABASE_URL is not configured.' }, { status: 503 });
  const user = await getCurrentUser();
  let agentId: string;
  try { agentId = requireAgentAccess(user); } catch (error) {
    return NextResponse.json({ error: error instanceof Error && error.message === 'UNAUTHORIZED' ? 'Authentication required.' : 'Forbidden.' }, { status: error instanceof Error && error.message === 'UNAUTHORIZED' ? 401 : 403 });
  }
  if (user?.role === 'super_admin' || user?.role === 'admin') {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
  }
  const startedAt = performance.now();
  let outcome: 'success' | 'error' = 'error';
  try {
    const [stats, recent] = await Promise.all([
      pool.query(AGENT_DASHBOARD_STATS_SQL, [agentId]),
      pool.query(AGENT_RECENT_BOOKINGS_SQL, [agentId]),
    ]);
    const s = stats.rows[0];
    outcome = 'success';
    return NextResponse.json({
      totalBookings: Number(s.total_bookings),
      todayBookings: Number(s.today_bookings),
      totalCommission: Number(s.total_commission),
      todayCommission: Number(s.today_commission),
      walletBalance: Number(s.wallet_balance),
      pendingPayouts: Number(s.pending_payouts),
      recentBookings: recent.rows,
    });
  } catch (error) {
    console.error('Unable to load agent dashboard aggregates.', error instanceof Error ? error.name : 'UnknownError');
    return NextResponse.json({ error: 'Unable to load agent dashboard data.' }, { status: 500 });
  } finally {
    metric('dashboard.request', 1, { dashboard: 'agent', outcome });
    metric('dashboard.duration_ms', performance.now() - startedAt, { dashboard: 'agent' });
  }
}

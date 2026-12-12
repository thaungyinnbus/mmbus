import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth-server';
import { isDatabaseConfigured, pool } from '@/lib/db';
import { requirePermission } from '@/lib/rbac';
import { metric } from '@vercel/functions';
import { ADMIN_DASHBOARD_STATS_SQL, ADMIN_RECENT_BOOKINGS_SQL } from '@/lib/dashboard-queries';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!isDatabaseConfigured()) return NextResponse.json({ error: 'DATABASE_URL is not configured.' }, { status: 503 });
  const user = await getCurrentUser();
  try { requirePermission(user, 'dashboard.view'); } catch (error) {
    return NextResponse.json({ error: error instanceof Error && error.message === 'UNAUTHORIZED' ? 'Authentication required.' : 'Forbidden.' }, { status: error instanceof Error && error.message === 'UNAUTHORIZED' ? 401 : 403 });
  }

  const startedAt = performance.now();
  let outcome: 'success' | 'error' = 'error';
  try {
    const [bookingStats, recent] = await Promise.all([
      pool.query(ADMIN_DASHBOARD_STATS_SQL),
      pool.query(ADMIN_RECENT_BOOKINGS_SQL),
    ]);
    const b = bookingStats.rows[0];
    outcome = 'success';
    return NextResponse.json({
      totalBookings: Number(b.total_bookings),
      todayBookings: Number(b.today_bookings),
      totalRevenue: Number(b.total_revenue),
      todayRevenue: Number(b.today_revenue),
      totalPassengers: Number(b.total_passengers),
      activeOperators: Number(b.active_operators),
      activeAgents: Number(b.active_agents),
      unverifiedAgents: Number(b.unverified_agents),
      pendingRefunds: Number(b.pending_refunds),
      totalWalletBalance: Number(b.total_wallet_balance),
      monthlyGrowth: null,
      recentBookings: recent.rows,
    });
  } catch (error) {
    console.error('Unable to load admin dashboard aggregates.', error instanceof Error ? error.name : 'UnknownError');
    return NextResponse.json({ error: 'Unable to load dashboard data.' }, { status: 500 });
  } finally {
    metric('dashboard.request', 1, { dashboard: 'admin', outcome });
    metric('dashboard.duration_ms', performance.now() - startedAt, { dashboard: 'admin' });
  }
}

import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth-server';
import { isDatabaseConfigured, pool } from '@/lib/db';
import { requireOperatorAccess } from '@/lib/rbac';
import { metric } from '@vercel/functions';
import {
  OPERATOR_DASHBOARD_STATS_SQL,
  OPERATOR_RECENT_BOOKINGS_SQL,
  OPERATOR_UPCOMING_TRIPS_SQL,
} from '@/lib/dashboard-queries';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!isDatabaseConfigured()) return NextResponse.json({ error: 'DATABASE_URL is not configured.' }, { status: 503 });
  const user = await getCurrentUser();
  let operatorId: string;
  try { operatorId = requireOperatorAccess(user); } catch (error) {
    return NextResponse.json({ error: error instanceof Error && error.message === 'UNAUTHORIZED' ? 'Authentication required.' : 'Forbidden.' }, { status: error instanceof Error && error.message === 'UNAUTHORIZED' ? 401 : 403 });
  }
  if (user?.role === 'super_admin' || user?.role === 'admin') {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
  }
  const startedAt = performance.now();
  let outcome: 'success' | 'error' = 'error';
  try {
    const [stats, upcoming, recent] = await Promise.all([
      pool.query(OPERATOR_DASHBOARD_STATS_SQL, [operatorId]),
      pool.query(OPERATOR_UPCOMING_TRIPS_SQL, [operatorId]),
      pool.query(OPERATOR_RECENT_BOOKINGS_SQL, [operatorId]),
    ]);
    const s = stats.rows[0];
    outcome = 'success';
    return NextResponse.json({
      totalBuses: Number(s.total_buses),
      totalTrips: Number(s.total_trips),
      totalBookings: Number(s.total_bookings),
      totalRevenue: Number(s.total_revenue),
      todayBookings: Number(s.today_bookings),
      todayRevenue: Number(s.today_revenue),
      activeTrips: Number(s.active_trips),
      upcomingTrips: Number(s.upcoming_trips),
      upcomingTripRows: upcoming.rows,
      recentBookings: recent.rows,
    });
  } catch (error) {
    console.error('Unable to load operator dashboard aggregates.', error instanceof Error ? error.name : 'UnknownError');
    return NextResponse.json({ error: 'Unable to load operator dashboard data.' }, { status: 500 });
  } finally {
    metric('dashboard.request', 1, { dashboard: 'operator', outcome });
    metric('dashboard.duration_ms', performance.now() - startedAt, { dashboard: 'operator' });
  }
}

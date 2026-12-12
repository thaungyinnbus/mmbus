import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth-server';
import { isDatabaseConfigured, pool } from '@/lib/db';
import { requireOperatorAccess } from '@/lib/rbac';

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
  try {
    const [stats, trips, upcoming, recent] = await Promise.all([
      pool.query(`
        SELECT (SELECT count(*)::int FROM buses WHERE operator_id = $1) AS total_buses,
               (SELECT count(*)::int FROM trips WHERE operator_id = $1) AS total_trips,
               (SELECT count(*)::int FROM trips WHERE operator_id = $1 AND status = 'scheduled' AND departure_time > now()) AS upcoming_trips,
               (SELECT count(*)::int FROM trips WHERE operator_id = $1 AND status = 'scheduled') AS active_trips,
               (SELECT count(*)::int FROM bookings WHERE operator_id = $1 AND status <> 'cancelled') AS total_bookings,
               (SELECT count(*)::int FROM bookings WHERE operator_id = $1 AND status <> 'cancelled' AND created_at >= date_trunc('day', now())) AS today_bookings,
               (SELECT coalesce(sum(total_amount), 0)::numeric FROM bookings WHERE operator_id = $1 AND status <> 'cancelled' AND payment_status IN ('paid', 'verified')) AS total_revenue,
               (SELECT coalesce(sum(total_amount), 0)::numeric FROM bookings WHERE operator_id = $1 AND status <> 'cancelled' AND payment_status IN ('paid', 'verified') AND created_at >= date_trunc('day', now())) AS today_revenue
      `, [operatorId]),
      pool.query(`SELECT id, route_id, departure_time, status FROM trips WHERE operator_id = $1 ORDER BY departure_time ASC LIMIT 250`, [operatorId]),
      pool.query(`SELECT id, route_id, departure_time FROM trips WHERE operator_id = $1 AND status = 'scheduled' AND departure_time > now() ORDER BY departure_time ASC LIMIT 5`, [operatorId]),
      pool.query(`
        SELECT id, booking_reference, passenger_name, passenger_phone, seat_numbers,
               total_amount, payment_status, status, created_at
        FROM bookings
        WHERE operator_id = $1
        ORDER BY created_at DESC
        LIMIT 10
      `, [operatorId]),
    ]);
    const s = stats.rows[0];
    return NextResponse.json({
      totalBuses: Number(s.total_buses),
      totalTrips: Number(s.total_trips),
      totalBookings: Number(s.total_bookings),
      totalRevenue: Number(s.total_revenue),
      todayBookings: Number(s.today_bookings),
      todayRevenue: Number(s.today_revenue),
      activeTrips: Number(s.active_trips),
      upcomingTrips: Number(s.upcoming_trips),
      trips: trips.rows,
      upcomingTripRows: upcoming.rows,
      recentBookings: recent.rows,
    });
  } catch {
    return NextResponse.json({ error: 'Unable to load operator dashboard data.' }, { status: 500 });
  }
}

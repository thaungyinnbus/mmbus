import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth-server';
import { isDatabaseConfigured, pool } from '@/lib/db';
import { requirePermission } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!isDatabaseConfigured()) return NextResponse.json({ error: 'DATABASE_URL is not configured.' }, { status: 503 });
  const user = await getCurrentUser();
  try { requirePermission(user, 'dashboard.view'); } catch (error) {
    return NextResponse.json({ error: error instanceof Error && error.message === 'UNAUTHORIZED' ? 'Authentication required.' : 'Forbidden.' }, { status: error instanceof Error && error.message === 'UNAUTHORIZED' ? 401 : 403 });
  }

  try {
    const [bookingStats, counts, refunds, recent] = await Promise.all([
      pool.query(`
        SELECT count(*)::int AS total_bookings,
               count(*) FILTER (WHERE created_at >= date_trunc('day', now()))::int AS today_bookings,
               count(*) FILTER (WHERE status <> 'cancelled' AND payment_status IN ('paid', 'verified'))::int AS revenue_bookings,
               coalesce(sum(total_amount) FILTER (WHERE status <> 'cancelled' AND payment_status IN ('paid', 'verified')), 0)::numeric AS total_revenue,
               coalesce(sum(total_amount) FILTER (WHERE created_at >= date_trunc('day', now()) AND status <> 'cancelled' AND payment_status IN ('paid', 'verified')), 0)::numeric AS today_revenue,
               coalesce(sum(cardinality(seat_numbers)) FILTER (WHERE status <> 'cancelled'), 0)::int AS total_passengers
        FROM bookings
      `),
      pool.query(`
        SELECT (SELECT count(*)::int FROM operators WHERE is_active) AS active_operators,
               (SELECT count(*)::int FROM agents WHERE is_active) AS active_agents,
               (SELECT coalesce(sum(balance), 0)::numeric FROM wallets WHERE is_active) AS total_wallet_balance
      `),
      pool.query(`SELECT count(*)::int AS pending_refunds FROM refund_requests WHERE status = 'pending'`),
      pool.query(`
        SELECT id, booking_reference, passenger_name, passenger_phone, seat_numbers,
               total_amount, payment_status, status, created_at
        FROM bookings
        ORDER BY created_at DESC
        LIMIT 10
      `),
    ]);
    const b = bookingStats.rows[0];
    const c = counts.rows[0];
    return NextResponse.json({
      totalBookings: Number(b.total_bookings),
      todayBookings: Number(b.today_bookings),
      totalRevenue: Number(b.total_revenue),
      todayRevenue: Number(b.today_revenue),
      totalPassengers: Number(b.total_passengers),
      activeOperators: Number(c.active_operators),
      activeAgents: Number(c.active_agents),
      pendingRefunds: Number(refunds.rows[0].pending_refunds),
      totalWalletBalance: Number(c.total_wallet_balance),
      monthlyGrowth: null,
      recentBookings: recent.rows,
    });
  } catch {
    return NextResponse.json({ error: 'Unable to load dashboard data.' }, { status: 500 });
  }
}

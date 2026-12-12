import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth-server';
import { isDatabaseConfigured, pool } from '@/lib/db';
import { requireAgentAccess } from '@/lib/rbac';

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
  try {
    const [stats, wallet, payouts, recent] = await Promise.all([
      pool.query(`
        SELECT count(*)::int AS total_bookings,
               count(*) FILTER (WHERE created_at >= date_trunc('day', now()))::int AS today_bookings,
               coalesce(sum(agent_commission) FILTER (WHERE status <> 'cancelled'), 0)::numeric AS total_commission,
               coalesce(sum(agent_commission) FILTER (WHERE status <> 'cancelled' AND created_at >= date_trunc('day', now())), 0)::numeric AS today_commission
        FROM bookings
        WHERE agent_id = $1
      `, [agentId]),
      pool.query(`SELECT coalesce(balance, 0)::numeric AS balance FROM wallets WHERE agent_id = $1 LIMIT 1`, [agentId]),
      pool.query(`
        SELECT coalesce(sum(commission_amount) FILTER (WHERE status = 'pending'), 0)::numeric AS pending_payouts
        FROM commission_payouts cp
        JOIN wallets w ON w.id = cp.wallet_id
        WHERE w.agent_id = $1
      `, [agentId]),
      pool.query(`
        SELECT id, booking_reference, passenger_name, passenger_phone, seat_numbers,
               total_amount, agent_commission, payment_status, status, created_at
        FROM bookings
        WHERE agent_id = $1
        ORDER BY created_at DESC
        LIMIT 10
      `, [agentId]),
    ]);
    const s = stats.rows[0];
    return NextResponse.json({
      totalBookings: Number(s.total_bookings),
      todayBookings: Number(s.today_bookings),
      totalCommission: Number(s.total_commission),
      todayCommission: Number(s.today_commission),
      walletBalance: Number(wallet.rows[0]?.balance || 0),
      pendingPayouts: Number(payouts.rows[0]?.pending_payouts || 0),
      recentBookings: recent.rows,
    });
  } catch {
    return NextResponse.json({ error: 'Unable to load agent dashboard data.' }, { status: 500 });
  }
}

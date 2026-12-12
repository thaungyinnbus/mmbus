import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth-server';
import { isDatabaseConfigured, pool } from '@/lib/db';
import { requirePermission } from '@/lib/rbac';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'DATABASE_URL is not configured.' }, { status: 503 });
  }

  try {
    const user = await getCurrentUser();
    try { requirePermission(user, 'wallets.view'); } catch (error) {
      return NextResponse.json({ error: error instanceof Error && error.message === 'UNAUTHORIZED' ? 'Authentication required.' : 'Forbidden.' }, { status: error instanceof Error && error.message === 'UNAUTHORIZED' ? 401 : 403 });
    }

    const [walletsResult, transactionsResult, statsResult, dailyTotalsResult] = await Promise.all([
      pool.query(
        `SELECT id, wallet_type, balance, frozen_balance, currency, is_active, created_at
         FROM wallets
         ORDER BY created_at DESC
         LIMIT 250`,
      ),
      pool.query(
        `SELECT id, transaction_type, amount, balance_after, reference_id, created_at
         FROM wallet_transactions
         ORDER BY created_at DESC
         LIMIT 50`,
      ),
      pool.query(
        `SELECT count(*)::int AS total_wallets,
                coalesce(sum(balance), 0)::numeric AS total_balance,
                count(*) FILTER (WHERE NOT is_active)::int AS total_inactive,
                count(*) FILTER (WHERE frozen_balance > 0)::int AS total_frozen
         FROM wallets`,
      ),
      pool.query(
        `SELECT coalesce(sum(amount) FILTER (WHERE transaction_type = 'deposit'), 0)::numeric AS today_deposits,
                coalesce(sum(amount) FILTER (WHERE transaction_type IN ('withdraw', 'withdrawal')), 0)::numeric AS today_withdrawals
         FROM wallet_transactions
         WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Yangon') AT TIME ZONE 'Asia/Yangon'
           AND created_at < (date_trunc('day', now() AT TIME ZONE 'Asia/Yangon') + interval '1 day') AT TIME ZONE 'Asia/Yangon'`,
      ),
    ]);

    const stats = statsResult.rows[0];
    const dailyTotals = dailyTotalsResult.rows[0];

    return NextResponse.json({
      wallets: walletsResult.rows,
      transactions: transactionsResult.rows,
      stats: {
        totalWallets: Number(stats.total_wallets),
        totalBalance: Number(stats.total_balance),
        totalInactive: Number(stats.total_inactive),
        totalFrozen: Number(stats.total_frozen),
        todayDeposits: Number(dailyTotals.today_deposits),
        todayWithdrawals: Number(dailyTotals.today_withdrawals),
      },
    });
  } catch (error) {
    console.error('Failed to load admin wallet data.', error);
    return NextResponse.json({ error: 'Unable to load wallet data.' }, { status: 500 });
  }
}

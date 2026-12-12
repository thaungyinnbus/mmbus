import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DASHBOARD_COMPLETED_REFUND_STATUS,
  DASHBOARD_FAILED_PAYMENT_STATUSES,
  DASHBOARD_PAID_STATUSES,
  calculateNetAmount,
  calculateNetCommission,
  dashboardBookingFilterSql,
  dashboardNetAmountSql,
  dashboardNetCommissionSql,
  dashboardPaidBookingFilterSql,
  dashboardTodayStartSql,
  isEligibleRevenueBooking,
} from '../lib/dashboard-metrics';
import {
  ADMIN_DASHBOARD_STATS_SQL,
  AGENT_DASHBOARD_STATS_SQL,
  OPERATOR_DASHBOARD_STATS_SQL,
  OPERATOR_RECENT_BOOKINGS_SQL,
} from '../lib/dashboard-queries';

test('revenue includes only confirmed bookings with a successful payment', () => {
  assert.equal(isEligibleRevenueBooking({ status: 'confirmed', payment_status: 'paid' }), true);
  assert.equal(isEligibleRevenueBooking({ status: 'confirmed', payment_status: 'verified' }), true);
  assert.equal(isEligibleRevenueBooking({ status: 'pending', payment_status: 'paid' }), false);
  assert.equal(isEligibleRevenueBooking({ status: 'cancelled', payment_status: 'paid' }), false);
  assert.equal(isEligibleRevenueBooking({ status: 'confirmed', payment_status: 'pending' }), false);
  assert.equal(isEligibleRevenueBooking({ status: 'confirmed', payment_status: 'failed' }), false);
  assert.deepEqual(DASHBOARD_PAID_STATUSES, ['paid', 'verified']);
  assert.deepEqual(DASHBOARD_FAILED_PAYMENT_STATUSES, ['failed', 'rejected', 'expired']);
});

test('booking counts exclude cancelled and failed payment attempts', () => {
  assert.equal(
    dashboardBookingFilterSql('b'),
    "b.status IN ('pending', 'confirmed') AND b.payment_status NOT IN ('failed', 'rejected', 'expired')",
  );
});

test('revenue subtracts completed refunds without going below zero', () => {
  assert.equal(DASHBOARD_COMPLETED_REFUND_STATUS, 'completed');
  assert.equal(calculateNetAmount(100_000, 25_000), 75_000);
  assert.equal(calculateNetAmount(100_000, 120_000), 0);
  assert.equal(calculateNetCommission(10_000, 100_000, 25_000), 7_500);
  assert.equal(calculateNetCommission(10_000, 0, 0), 0);
  assert.equal(
    dashboardNetAmountSql('b.total_amount', 'refunds.refunded_amount'),
    'GREATEST(b.total_amount - COALESCE(refunds.refunded_amount, 0), 0)',
  );
  assert.equal(
    dashboardNetCommissionSql('b.agent_commission', 'b.total_amount', 'refunds.refunded_amount'),
    'CASE WHEN b.total_amount > 0 THEN COALESCE(b.agent_commission, 0) * (GREATEST(b.total_amount - COALESCE(refunds.refunded_amount, 0), 0)) / b.total_amount ELSE 0 END',
  );
});

test('today aggregation uses Myanmar local midnight and exclusive next-day boundary', () => {
  assert.equal(
    dashboardTodayStartSql(),
    "(date_trunc('day', now() AT TIME ZONE 'Asia/Yangon') AT TIME ZONE 'Asia/Yangon')",
  );
  assert.match(ADMIN_DASHBOARD_STATS_SQL, /created_at >= day_range\.today_start AND b\.created_at < day_range\.today_start \+ interval '1 day'/);
});

test('admin aggregate counts pending refunds and computes unverified agents from the database', () => {
  assert.match(ADMIN_DASHBOARD_STATS_SQL, /FROM refund_requests WHERE status = 'pending'/);
  assert.match(ADMIN_DASHBOARD_STATS_SQL, /WHERE status = 'completed'\s+GROUP BY booking_id/);
  assert.match(ADMIN_DASHBOARD_STATS_SQL, /status = 'confirmed' AND b\.payment_status IN \('paid', 'verified'\)/);
  assert.match(ADMIN_DASHBOARD_STATS_SQL, /GREATEST\(b\.total_amount - COALESCE\(b\.refunded_amount, 0\), 0\)/);
  assert.match(ADMIN_DASHBOARD_STATS_SQL, /FROM agents WHERE NOT is_verified/);
  assert.match(ADMIN_DASHBOARD_STATS_SQL, /FROM eligible_bookings b\s+CROSS JOIN day_range/);
  assert.doesNotMatch(ADMIN_DASHBOARD_STATS_SQL, /LIMIT\s+\d+/i);
});

test('operator totals and recent bookings are scoped to their owning trip', () => {
  assert.match(OPERATOR_DASHBOARD_STATS_SQL, /JOIN trips t ON t\.id = b\.trip_id AND t\.operator_id = \$1/);
  assert.match(OPERATOR_DASHBOARD_STATS_SQL, /rt\.operator_id = \$1/);
  assert.match(OPERATOR_DASHBOARD_STATS_SQL, /rr\.status = 'completed'/);
  assert.match(OPERATOR_DASHBOARD_STATS_SQL, /b\.status = 'confirmed' AND b\.payment_status IN \('paid', 'verified'\)/);
  assert.match(OPERATOR_RECENT_BOOKINGS_SQL, /JOIN trips t ON t\.id = b\.trip_id AND t\.operator_id = \$1/);
  assert.doesNotMatch(OPERATOR_DASHBOARD_STATS_SQL, /LIMIT\s+\d+/i);
});

test('agent totals use agent-owned bookings and all wallets for balances and pending payouts', () => {
  assert.match(AGENT_DASHBOARD_STATS_SQL, /WHERE b\.agent_id = \$1/);
  assert.match(AGENT_DASHBOARD_STATS_SQL, /WHERE agent_id = \$1 AND is_active/);
  assert.match(AGENT_DASHBOARD_STATS_SQL, /w\.agent_id = \$1 AND cp\.status = 'pending'/);
  assert.match(AGENT_DASHBOARD_STATS_SQL, /rr\.status = 'completed'/);
  assert.doesNotMatch(AGENT_DASHBOARD_STATS_SQL, /LIMIT\s+\d+/i);
});

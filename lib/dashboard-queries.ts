import {
  dashboardBookingFilterSql,
  dashboardNetAmountSql,
  dashboardNetCommissionSql,
  dashboardPaidBookingFilterSql,
  dashboardTodayStartSql,
} from './dashboard-metrics';

const todayStart = dashboardTodayStartSql();
const todayRange = (alias: string) =>
  `${alias}.created_at >= day_range.today_start AND ${alias}.created_at < day_range.today_start + interval '1 day'`;
const activeBooking = dashboardBookingFilterSql('b');
const paidBooking = dashboardPaidBookingFilterSql('b');
const netRevenue = dashboardNetAmountSql('b.total_amount', 'b.refunded_amount');
const netCommission = dashboardNetCommissionSql(
  'b.agent_commission',
  'b.total_amount',
  'b.refunded_amount',
);

export const ADMIN_DASHBOARD_STATS_SQL = `
  WITH day_range AS (
    SELECT ${todayStart} AS today_start
  ),
  eligible_bookings AS (
    SELECT b.*,
           COALESCE(refunds.refunded_amount, 0) AS refunded_amount
    FROM bookings b
    LEFT JOIN (
      SELECT booking_id, sum(refund_amount) AS refunded_amount
      FROM refund_requests
      WHERE status = 'completed'
      GROUP BY booking_id
    ) refunds ON refunds.booking_id = b.id
  )
  SELECT
    count(*) FILTER (
      WHERE ${dashboardBookingFilterSql('b')}
    )::int AS total_bookings,
    count(*) FILTER (
      WHERE ${dashboardBookingFilterSql('b')} AND ${todayRange('b')}
    )::int AS today_bookings,
    COALESCE(sum(${netRevenue}) FILTER (
      WHERE ${dashboardPaidBookingFilterSql('b')}
    ), 0)::numeric AS total_revenue,
    COALESCE(sum(${netRevenue}) FILTER (
      WHERE ${dashboardPaidBookingFilterSql('b')} AND ${todayRange('b')}
    ), 0)::numeric AS today_revenue,
    COALESCE(sum(cardinality(b.seat_numbers)) FILTER (
      WHERE ${dashboardPaidBookingFilterSql('b')} AND ${netRevenue} > 0
    ), 0)::int AS total_passengers,
    (SELECT count(*)::int FROM operators WHERE is_active) AS active_operators,
    (SELECT count(*)::int FROM agents WHERE is_active) AS active_agents,
    (SELECT count(*)::int FROM agents WHERE NOT is_verified) AS unverified_agents,
    (SELECT count(*)::int FROM refund_requests WHERE status = 'pending') AS pending_refunds,
    (SELECT COALESCE(sum(balance), 0)::numeric FROM wallets WHERE is_active) AS total_wallet_balance
  FROM eligible_bookings b
  CROSS JOIN day_range
`;

export const OPERATOR_DASHBOARD_STATS_SQL = `
  WITH day_range AS (
    SELECT ${todayStart} AS today_start
  ),
  owned_bookings AS (
    SELECT b.*,
           COALESCE(refunds.refunded_amount, 0) AS refunded_amount
    FROM bookings b
    JOIN trips t ON t.id = b.trip_id AND t.operator_id = $1
    LEFT JOIN (
      SELECT rr.booking_id, sum(rr.refund_amount) AS refunded_amount
      FROM refund_requests rr
      JOIN bookings rb ON rb.id = rr.booking_id
      JOIN trips rt ON rt.id = rb.trip_id AND rt.operator_id = $1
      WHERE rr.status = 'completed'
      GROUP BY rr.booking_id
    ) refunds ON refunds.booking_id = b.id
  )
  SELECT
    (SELECT count(*)::int FROM buses WHERE operator_id = $1) AS total_buses,
    (SELECT count(*)::int FROM trips WHERE operator_id = $1) AS total_trips,
    (SELECT count(*)::int FROM trips WHERE operator_id = $1 AND status = 'scheduled'
       AND departure_time > now()) AS upcoming_trips,
    (SELECT count(*)::int FROM trips WHERE operator_id = $1 AND status = 'scheduled') AS active_trips,
    count(*) FILTER (WHERE ${activeBooking})::int AS total_bookings,
    count(*) FILTER (WHERE ${activeBooking} AND ${todayRange('b')})::int AS today_bookings,
    COALESCE(sum(${netRevenue}) FILTER (WHERE ${paidBooking}), 0)::numeric AS total_revenue,
    COALESCE(sum(${netRevenue}) FILTER (
      WHERE ${paidBooking} AND ${todayRange('b')}
    ), 0)::numeric AS today_revenue
  FROM owned_bookings b
  CROSS JOIN day_range
`;

export const AGENT_DASHBOARD_STATS_SQL = `
  WITH day_range AS (
    SELECT ${todayStart} AS today_start
  ),
  owned_bookings AS (
    SELECT b.*,
           COALESCE(refunds.refunded_amount, 0) AS refunded_amount
    FROM bookings b
    LEFT JOIN (
      SELECT rr.booking_id, sum(rr.refund_amount) AS refunded_amount
      FROM refund_requests rr
      JOIN bookings rb ON rb.id = rr.booking_id
      WHERE rb.agent_id = $1 AND rr.status = 'completed'
      GROUP BY rr.booking_id
    ) refunds ON refunds.booking_id = b.id
    WHERE b.agent_id = $1
  )
  SELECT
    count(*) FILTER (WHERE ${activeBooking})::int AS total_bookings,
    count(*) FILTER (WHERE ${activeBooking} AND ${todayRange('b')})::int AS today_bookings,
    COALESCE(sum(${netCommission}) FILTER (
      WHERE ${paidBooking} AND ${netRevenue} > 0
    ), 0)::numeric AS total_commission,
    COALESCE(sum(${netCommission}) FILTER (
      WHERE ${paidBooking} AND ${netRevenue} > 0 AND ${todayRange('b')}
    ), 0)::numeric AS today_commission,
    COALESCE((
      SELECT sum(balance) FROM wallets
      WHERE agent_id = $1 AND is_active
    ), 0)::numeric AS wallet_balance,
    COALESCE((
      SELECT sum(cp.commission_amount)
      FROM commission_payouts cp
      JOIN wallets w ON w.id = cp.wallet_id
      WHERE w.agent_id = $1 AND cp.status = 'pending'
    ), 0)::numeric AS pending_payouts
  FROM owned_bookings b
  CROSS JOIN day_range
`;

export const ADMIN_RECENT_BOOKINGS_SQL = `
  SELECT id, booking_reference, passenger_name, passenger_phone, seat_numbers,
         total_amount, payment_status, status, created_at
  FROM bookings
  ORDER BY created_at DESC
  LIMIT 10
`;

export const OPERATOR_RECENT_BOOKINGS_SQL = `
  SELECT b.id, b.booking_reference, b.passenger_name, b.passenger_phone, b.seat_numbers,
         b.total_amount, b.payment_status, b.status, b.created_at
  FROM bookings b
  JOIN trips t ON t.id = b.trip_id AND t.operator_id = $1
  ORDER BY b.created_at DESC
  LIMIT 10
`;

export const AGENT_RECENT_BOOKINGS_SQL = `
  SELECT id, booking_reference, passenger_name, passenger_phone, seat_numbers,
         total_amount, agent_commission, payment_status, status, created_at
  FROM bookings
  WHERE agent_id = $1
  ORDER BY created_at DESC
  LIMIT 10
`;

export const OPERATOR_UPCOMING_TRIPS_SQL = `
  SELECT id, route_id, departure_time
  FROM trips
  WHERE operator_id = $1 AND status = 'scheduled' AND departure_time > now()
  ORDER BY departure_time ASC
  LIMIT 5
`;

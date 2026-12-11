import { normalizeAmount, PAYMENT_CURRENCY } from './manual-payment';

type QueryResult<Row> = {
  rows: Row[];
  rowCount?: number | null;
};

export type PaymentReviewClient = {
  query<Row = Record<string, unknown>>(text: string, values?: unknown[]): Promise<QueryResult<Row>>;
};

export type PaymentDecision = 'approve' | 'reject';

type BookingRow = {
  booking_id: string;
  booking_status: string;
  booking_payment_status: string;
  payment_expires_at: string;
  seat_numbers: string[];
  trip_id: string;
  booking_amount: string;
  departure_time: string;
};

type PaymentRow = {
  id: string;
  booking_id: string;
  payment_status: string;
  transaction_ref: string;
  amount: string;
  currency: string;
  manual_payment_method_id: string | null;
};

export type PaymentReviewResult = {
  status: number;
  body: { ok?: boolean; paymentStatus?: string; error?: string };
};

export async function reviewManualPayment(
  client: PaymentReviewClient,
  input: { paymentId: string; reviewerId: string; decision: PaymentDecision; reason: string | null },
): Promise<PaymentReviewResult> {
  if (input.decision === 'reject' && !input.reason) {
    return { status: 400, body: { error: 'A rejection reason is required.' } };
  }

  await client.query('BEGIN');
  try {
    await client.query('SELECT expire_pending_manual_payments()');
    const { rows: bookings } = await client.query<BookingRow>(
      `SELECT b.id AS booking_id, b.status AS booking_status, b.payment_status AS booking_payment_status,
              b.payment_expires_at, b.seat_numbers, b.trip_id, b.total_amount::text AS booking_amount,
              t.departure_time
       FROM payments p
       JOIN bookings b ON b.id = p.booking_id
       JOIN trips t ON t.id = b.trip_id
       WHERE p.id = $1
       FOR UPDATE OF b, t`,
      [input.paymentId],
    );
    if (!bookings[0]) {
      await client.query('ROLLBACK');
      return { status: 404, body: { error: 'Payment not found.' } };
    }

    const booking = bookings[0];
    const { rows: payments } = await client.query<PaymentRow>(
      `SELECT p.id, p.booking_id, p.payment_status, p.transaction_ref, p.amount::text AS amount,
              p.currency, p.manual_payment_method_id, p.created_at
       FROM payments p
       WHERE p.id = $1
         AND p.id = (
           SELECT latest.id FROM payments latest
           WHERE latest.booking_id = p.booking_id
           ORDER BY latest.created_at DESC, latest.id DESC LIMIT 1
         )
       FOR UPDATE`,
      [input.paymentId],
    );
    if (!payments[0]) {
      await client.query('ROLLBACK');
      return { status: 404, body: { error: 'Only the latest payment submission can be reviewed.' } };
    }

    const payment = payments[0];
    if (payment.payment_status === 'expired' || booking.booking_status === 'cancelled') {
      await client.query('COMMIT');
      return { status: 409, body: { error: 'The booking or payment has expired.' } };
    }
    if (!['pending', 'under_review'].includes(payment.payment_status) || booking.booking_payment_status === 'paid') {
      await client.query('ROLLBACK');
      return { status: 409, body: { error: 'This payment is no longer reviewable.' } };
    }
    if (new Date(booking.payment_expires_at) <= new Date() || new Date(booking.departure_time) <= new Date()) {
      const { rows: expiringPayments } = await client.query<{ id: string; payment_status: string }>(
        `SELECT id, payment_status FROM payments
         WHERE booking_id = $1 AND payment_status IN ('pending', 'under_review')
         FOR UPDATE`,
        [booking.booking_id],
      );
      for (const expiringPayment of expiringPayments) {
        await client.query(
          `UPDATE payments SET payment_status = 'expired' WHERE id = $1`,
          [expiringPayment.id],
        );
        await client.query(
          `INSERT INTO payment_review_history
             (payment_id, action, from_status, to_status, reason)
           VALUES ($1, 'expired', $2, 'expired', 'Payment window expired.')`,
          [expiringPayment.id, expiringPayment.payment_status],
        );
      }
      const { rowCount = 0 } = await client.query(
        `UPDATE seats
         SET status = 'available'
         WHERE trip_id = $1 AND seat_number = ANY($2::text[]) AND status = 'booked'`,
        [booking.trip_id, booking.seat_numbers],
      );
      await client.query(
        `UPDATE trips
         SET available_seats = LEAST(
           available_seats + $1,
           (SELECT count(*)::integer FROM seats WHERE trip_id = $2)
         )
         WHERE id = $2`,
        [rowCount, booking.trip_id],
      );
      await client.query(
        `UPDATE bookings SET payment_status = 'failed', status = 'cancelled' WHERE id = $1`,
        [booking.booking_id],
      );
      await client.query('COMMIT');
      return { status: 409, body: { error: 'The booking payment window has expired.' } };
    }
    if (
      !payment.manual_payment_method_id
      || payment.currency !== PAYMENT_CURRENCY
      || normalizeAmount(payment.amount) !== normalizeAmount(booking.booking_amount)
    ) {
      await client.query('ROLLBACK');
      return { status: 409, body: { error: 'Payment amount, currency, or method configuration is invalid.' } };
    }
    if (booking.booking_status !== 'pending') {
      await client.query('ROLLBACK');
      return { status: 409, body: { error: 'The booking is not pending confirmation.' } };
    }

    if (input.decision === 'approve') {
      const { rows: seats } = await client.query<{ id: string; seat_number: string }>(
        `SELECT id, seat_number
         FROM seats
         WHERE trip_id = $1 AND seat_number = ANY($2::text[]) AND status = 'booked'
         FOR UPDATE`,
        [booking.trip_id, booking.seat_numbers],
      );
      if (seats.length !== booking.seat_numbers.length) {
        await client.query('ROLLBACK');
        return { status: 409, body: { error: 'One or more booking seats are no longer reserved.' } };
      }

      await client.query(
        `UPDATE payments
         SET payment_status = 'verified', verified_at = now(), verified_by = $1
         WHERE id = $2`,
        [input.reviewerId, input.paymentId],
      );
      await client.query(
        `UPDATE bookings
         SET payment_status = 'paid', status = 'confirmed', payment_reference = $1
         WHERE id = $2`,
        [payment.transaction_ref, booking.booking_id],
      );
      await client.query(
        `INSERT INTO payment_review_history
           (payment_id, actor_user_id, action, from_status, to_status, reason)
         VALUES ($1, $2, 'approved', $3, 'verified', $4)`,
        [input.paymentId, input.reviewerId, payment.payment_status, input.reason],
      );
    } else {
      await client.query(
        `UPDATE payments
         SET payment_status = 'rejected', verified_at = now(), verified_by = $1
         WHERE id = $2`,
        [input.reviewerId, input.paymentId],
      );
      await client.query(
        `UPDATE bookings SET payment_status = 'failed' WHERE id = $1`,
        [booking.booking_id],
      );
      await client.query(
        `INSERT INTO payment_review_history
           (payment_id, actor_user_id, action, from_status, to_status, reason)
         VALUES ($1, $2, 'rejected', $3, 'rejected', $4)`,
        [input.paymentId, input.reviewerId, payment.payment_status, input.reason],
      );
    }

    await client.query('COMMIT');
    return {
      status: 200,
      body: { ok: true, paymentStatus: input.decision === 'approve' ? 'verified' : 'rejected' },
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

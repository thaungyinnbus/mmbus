import { NextRequest, NextResponse } from 'next/server';
import { isDatabaseConfigured, pool } from '@/lib/db';

export async function GET(request: NextRequest, { params }: { params: { reference: string } }) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'DATABASE_URL is not configured.' }, { status: 503 });
  }
  const reference = params.reference.trim().toUpperCase();
  const phone = (request.headers.get('x-booking-phone') || '').replace(/[\s-]/g, '');
  if (!/^MMB-[A-F0-9]{32}$/.test(reference) || !/^[0-9]{7,15}$/.test(phone)) {
    return NextResponse.json({ error: 'Booking verification failed.' }, { status: 404 });
  }

  try {
    const { rows: bookings } = await pool.query(
      `SELECT id FROM bookings
       WHERE booking_reference = $1
         AND regexp_replace(passenger_phone, '[[:space:]-]', '', 'g') = $2
       LIMIT 1`,
      [reference, phone],
    );
    if (!bookings[0]) {
      return NextResponse.json({ error: 'Booking not found or phone verification failed.' }, { status: 404 });
    }

    const [payments, history] = await Promise.all([
      pool.query(
        `SELECT p.id, p.payment_method, p.transaction_ref, p.payment_status, p.amount, p.currency,
                p.transfer_at, p.created_at, p.verified_at, (proof.id IS NOT NULL) AS has_proof
         FROM payments p
         LEFT JOIN payment_proofs proof ON proof.payment_id = p.id
         WHERE p.booking_id = $1
         ORDER BY p.created_at DESC, p.id DESC`,
        [bookings[0].id],
      ),
      pool.query(
        `SELECT h.payment_id, h.action, h.from_status, h.to_status, h.reason, h.created_at
         FROM payment_review_history h
         JOIN payments p ON p.id = h.payment_id
         WHERE p.booking_id = $1
         ORDER BY h.created_at DESC, h.id DESC`,
        [bookings[0].id],
      ),
    ]);

    return NextResponse.json(
      { payments: payments.rows, history: history.rows },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return NextResponse.json({ error: 'Unable to load payment history.' }, { status: 500 });
  }
}

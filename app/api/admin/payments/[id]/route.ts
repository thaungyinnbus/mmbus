import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth-server';
import { isDatabaseConfigured, pool } from '@/lib/db';
import { requirePermission } from '@/lib/rbac';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'DATABASE_URL is not configured.' }, { status: 503 });
  }
  const user = await getCurrentUser();
  try { requirePermission(user, 'payments.view'); } catch (error) {
    return NextResponse.json({ error: error instanceof Error && error.message === 'UNAUTHORIZED' ? 'Authentication required.' : 'Forbidden.' }, { status: error instanceof Error && error.message === 'UNAUTHORIZED' ? 401 : 403 });
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.id)) {
    return NextResponse.json({ error: 'Invalid payment ID.' }, { status: 400 });
  }

  try {
    const [payments, history] = await Promise.all([
      pool.query(
        `SELECT p.id, p.booking_id, p.payment_method, p.manual_payment_method_id, p.transaction_ref,
                p.payment_status, p.amount, p.currency, p.transfer_at, p.merchant_account_name,
                p.merchant_account_number, p.created_at, p.verified_at, p.verified_by,
                b.booking_reference, b.passenger_name, b.passenger_phone, b.passenger_email,
                b.seat_numbers, b.total_amount AS booking_amount, b.status AS booking_status,
                b.payment_expires_at, (proof.id IS NOT NULL) AS has_proof,
                proof.mime_type AS proof_mime_type, proof.file_name AS proof_file_name
         FROM payments p
         JOIN bookings b ON b.id = p.booking_id
         LEFT JOIN payment_proofs proof ON proof.payment_id = p.id
         WHERE p.id = $1`,
        [params.id],
      ),
      pool.query(
        `SELECT action, from_status, to_status, reason, actor_user_id, created_at
         FROM payment_review_history
         WHERE payment_id = $1
         ORDER BY created_at DESC, id DESC`,
        [params.id],
      ),
    ]);
    if (!payments.rows[0]) return NextResponse.json({ error: 'Payment not found.' }, { status: 404 });
    return NextResponse.json(
      { payment: payments.rows[0], history: history.rows },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return NextResponse.json({ error: 'Unable to load payment details.' }, { status: 500 });
  }
}

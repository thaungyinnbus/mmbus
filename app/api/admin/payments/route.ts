import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth-server';
import { isDatabaseConfigured, pool } from '@/lib/db';
import { requirePermission } from '@/lib/rbac';

const paymentStatuses = new Set(['pending', 'under_review', 'verified', 'rejected', 'expired', 'all']);

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'DATABASE_URL is not configured.' }, { status: 503 });
  }
  const user = await getCurrentUser();
  try { requirePermission(user, 'payments.view'); } catch (error) {
    return NextResponse.json({ error: error instanceof Error && error.message === 'UNAUTHORIZED' ? 'Authentication required.' : 'Forbidden.' }, { status: error instanceof Error && error.message === 'UNAUTHORIZED' ? 401 : 403 });
  }

  const search = request.nextUrl.searchParams;
  const status = search.get('status') || 'under_review';
  const query = (search.get('q') || '').trim().slice(0, 120);
  if (!paymentStatuses.has(status)) {
    return NextResponse.json({ error: 'Unsupported payment status.' }, { status: 400 });
  }
  const rawLimit = Number.parseInt(search.get('limit') || '', 10);
  const rawOffset = Number.parseInt(search.get('offset') || '', 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 50;
  const offset = Number.isFinite(rawOffset) ? Math.min(Math.max(rawOffset, 0), 10000) : 0;

  const values: unknown[] = [];
  const conditions: string[] = [];
  if (status !== 'all') {
    values.push(status);
    conditions.push(`p.payment_status = $${values.length}`);
  }
  if (query) {
    values.push(`%${query.replace(/[\\%_]/g, '\\$&')}%`);
    conditions.push(`(b.booking_reference ILIKE $${values.length} ESCAPE '\\' OR p.transaction_ref ILIKE $${values.length} ESCAPE '\\')`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  values.push(limit, offset);

  try {
    const { rows } = await pool.query(
      `SELECT p.id, p.booking_id, p.payment_method, p.transaction_ref, p.payment_status,
              p.amount, p.currency, p.transfer_at, p.merchant_account_name, p.merchant_account_number,
              p.created_at, p.verified_at, p.verified_by,
              b.booking_reference, b.passenger_name, b.passenger_phone, b.total_amount AS booking_amount,
              b.payment_expires_at, b.seat_numbers, b.status AS booking_status,
              (proof.id IS NOT NULL) AS has_proof,
              count(*) OVER()::int AS total_count
       FROM payments p
       JOIN bookings b ON b.id = p.booking_id
       LEFT JOIN payment_proofs proof ON proof.payment_id = p.id
       ${where}
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );
    return NextResponse.json(
      { payments: rows, total: rows[0]?.total_count ?? 0, limit, offset },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return NextResponse.json({ error: 'Unable to load payments.' }, { status: 500 });
  }
}

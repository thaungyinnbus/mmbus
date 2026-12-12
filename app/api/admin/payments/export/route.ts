import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth-server';
import { isDatabaseConfigured, pool } from '@/lib/db';
import { requirePermission } from '@/lib/rbac';
import { csvCell } from '@/lib/manual-payment';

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
  const status = search.get('status') || 'all';
  const query = (search.get('q') || '').trim().slice(0, 120);
  if (!paymentStatuses.has(status)) {
    return NextResponse.json({ error: 'Unsupported payment status.' }, { status: 400 });
  }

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

  try {
    const { rows } = await pool.query(
      `SELECT b.booking_reference, p.payment_method, p.transaction_ref, p.payment_status,
              p.amount, p.currency, p.transfer_at, b.passenger_name, b.passenger_phone,
              b.seat_numbers, p.created_at, p.verified_at
       FROM payments p
       JOIN bookings b ON b.id = p.booking_id
       ${where}
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT 5000`,
      values,
    );
    const columns = [
      'booking_reference', 'payment_method', 'transaction_ref', 'payment_status',
      'amount', 'currency', 'transfer_at', 'passenger_name', 'passenger_phone',
      'seat_numbers', 'submitted_at', 'reviewed_at',
    ];
    const content = [
      columns.map(csvCell).join(','),
      ...rows.map(row => [
        row.booking_reference,
        row.payment_method,
        row.transaction_ref,
        row.payment_status,
        row.amount,
        row.currency,
        row.transfer_at,
        row.passenger_name,
        row.passenger_phone,
        Array.isArray(row.seat_numbers) ? row.seat_numbers.join(' ') : row.seat_numbers,
        row.created_at,
        row.verified_at,
      ].map(csvCell).join(',')),
    ].join('\r\n');

    return new NextResponse(content, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="manual-payments.csv"',
        'Cache-Control': 'private, no-store',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Unable to export payment report.' }, { status: 500 });
  }
}

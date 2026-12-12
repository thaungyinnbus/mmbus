import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth-server';
import { isDatabaseConfigured, pool } from '@/lib/db';
import { reviewManualPayment, type PaymentDecision } from '@/lib/manual-payment-review';
import { requirePermission } from '@/lib/rbac';

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'DATABASE_URL is not configured.' }, { status: 503 });
  }
  const user = await getCurrentUser();
  try { requirePermission(user, 'payments.manage'); } catch (error) {
    return NextResponse.json({ error: error instanceof Error && error.message === 'UNAUTHORIZED' ? 'Authentication required.' : 'Forbidden.' }, { status: error instanceof Error && error.message === 'UNAUTHORIZED' ? 401 : 403 });
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.id)) {
    return NextResponse.json({ error: 'Invalid payment ID.' }, { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const rawDecision = body.decision ?? body.status;
  const decision: PaymentDecision | null = rawDecision === 'approve' || rawDecision === 'verified'
    ? 'approve'
    : rawDecision === 'reject' || rawDecision === 'rejected'
      ? 'reject'
      : null;
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (!decision) return NextResponse.json({ error: 'Choose approve or reject.' }, { status: 400 });
  if (reason.length > 1000 || (decision === 'reject' && !reason)) {
    return NextResponse.json({ error: 'A rejection reason of up to 1000 characters is required.' }, { status: 400 });
  }

  const client = await pool.connect();
  try {
    if (!user) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    const result = await reviewManualPayment(client, {
      paymentId: params.id,
      reviewerId: user.id,
      decision,
      reason: reason || null,
    });
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
      return NextResponse.json({ error: 'This booking already has a verified manual payment.' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Unable to review payment.' }, { status: 500 });
  } finally {
    client.release();
  }
}

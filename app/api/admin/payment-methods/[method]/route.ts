import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth-server';
import { isDatabaseConfigured, pool } from '@/lib/db';
import { requirePermission } from '@/lib/rbac';
import { normalizePaymentMethod } from '@/lib/manual-payment';

export async function PUT(request: NextRequest, { params }: { params: { method: string } }) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'DATABASE_URL is not configured.' }, { status: 503 });
  }
  const user = await getCurrentUser();
  try { requirePermission(user, 'gateways.manage'); } catch (error) {
    return NextResponse.json({ error: error instanceof Error && error.message === 'UNAUTHORIZED' ? 'Authentication required.' : 'Forbidden.' }, { status: error instanceof Error && error.message === 'UNAUTHORIZED' ? 401 : 403 });
  }

  const method = normalizePaymentMethod(params.method);
  if (!method) return NextResponse.json({ error: 'Unsupported manual payment method.' }, { status: 404 });

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const merchantAccountName = typeof body.merchantAccountName === 'string' ? body.merchantAccountName.trim() : '';
  const merchantAccountNumber = typeof body.merchantAccountNumber === 'string' ? body.merchantAccountNumber.trim() : '';
  const instructions = typeof body.instructions === 'string' ? body.instructions.trim() : '';
  const qrImageUrl = typeof body.qrImageUrl === 'string' && body.qrImageUrl.trim() ? body.qrImageUrl.trim() : null;
  const enabled = body.enabled;

  if (
    merchantAccountName.length > 200
    || merchantAccountNumber.length > 100
    || instructions.length > 2000
    || typeof enabled !== 'boolean'
    || (enabled && (!merchantAccountName || !merchantAccountNumber))
  ) {
    return NextResponse.json({ error: 'Enter valid payment method details.' }, { status: 400 });
  }

  if (qrImageUrl) {
    try {
      const parsed = new URL(qrImageUrl);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password || qrImageUrl.length > 2048) {
        return NextResponse.json({ error: 'QR image URL must be a valid HTTPS URL.' }, { status: 400 });
      }
    } catch {
      return NextResponse.json({ error: 'QR image URL must be a valid HTTPS URL.' }, { status: 400 });
    }
  }

  try {
    const { rows } = await pool.query(
      `UPDATE manual_payment_methods
       SET merchant_account_name = $1, merchant_account_number = $2, qr_image_url = $3,
           instructions = $4, is_enabled = $5, updated_at = now()
       WHERE method_key = $6
       RETURNING method_key, display_name, merchant_account_name, merchant_account_number,
                 qr_image_url, instructions, is_enabled, updated_at`,
      [
        merchantAccountName || null,
        merchantAccountNumber || null,
        qrImageUrl,
        instructions || null,
        enabled,
        method,
      ],
    );
    if (!rows[0]) return NextResponse.json({ error: 'Payment method not found.' }, { status: 404 });
    return NextResponse.json({ method: rows[0] }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Unable to update payment method configuration.' }, { status: 500 });
  }
}

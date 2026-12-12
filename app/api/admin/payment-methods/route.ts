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
  const user = await getCurrentUser();
  try { requirePermission(user, 'gateways.manage'); } catch (error) {
    return NextResponse.json({ error: error instanceof Error && error.message === 'UNAUTHORIZED' ? 'Authentication required.' : 'Forbidden.' }, { status: error instanceof Error && error.message === 'UNAUTHORIZED' ? 401 : 403 });
  }

  try {
    const { rows } = await pool.query(
      `SELECT method_key, display_name, merchant_account_name, merchant_account_number,
              qr_image_url, instructions, is_enabled, updated_at
       FROM manual_payment_methods
       ORDER BY method_key`,
    );
    return NextResponse.json({ methods: rows }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Unable to load payment method configuration.' }, { status: 500 });
  }
}

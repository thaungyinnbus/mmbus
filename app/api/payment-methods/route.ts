import { NextResponse } from 'next/server';
import { isDatabaseConfigured, pool } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'DATABASE_URL is not configured.' }, { status: 503 });
  }

  try {
    const { rows } = await pool.query(
      `SELECT method_key, display_name, merchant_account_name, merchant_account_number,
              qr_image_url, instructions
       FROM manual_payment_methods
       WHERE is_enabled
         AND nullif(btrim(merchant_account_name), '') IS NOT NULL
         AND nullif(btrim(merchant_account_number), '') IS NOT NULL
       ORDER BY CASE method_key WHEN 'kpay' THEN 1 WHEN 'wavepay' THEN 2 ELSE 3 END`,
    );
    return NextResponse.json(
      { methods: rows },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return NextResponse.json({ error: 'Unable to load payment methods.' }, { status: 500 });
  }
}

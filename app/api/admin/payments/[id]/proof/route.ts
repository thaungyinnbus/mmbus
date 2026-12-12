import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth-server';
import { isDatabaseConfigured, pool } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'DATABASE_URL is not configured.' }, { status: 503 });
  }
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  if (!['admin', 'super_admin'].includes(user.role)) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 });
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.id)) {
    return NextResponse.json({ error: 'Invalid payment ID.' }, { status: 400 });
  }

  try {
    const { rows } = await pool.query(
      `SELECT proof.file_name, proof.mime_type, proof.content
       FROM payment_proofs proof
       JOIN payments p ON p.id = proof.payment_id
       WHERE p.id = $1`,
      [params.id],
    );
    if (!rows[0]) return NextResponse.json({ error: 'Payment proof not found.' }, { status: 404 });
    const inline = rows[0].mime_type.startsWith('image/');
    const disposition = inline ? 'inline' : 'attachment';
    const fileName = String(rows[0].file_name).replace(/[^A-Za-z0-9._-]/g, '_');
    return new NextResponse(rows[0].content, {
      headers: {
        'Content-Type': rows[0].mime_type,
        'Content-Disposition': `${disposition}; filename="${fileName}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    });
  } catch {
    return NextResponse.json({ error: 'Unable to load payment proof.' }, { status: 500 });
  }
}

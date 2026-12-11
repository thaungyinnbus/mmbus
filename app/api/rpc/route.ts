import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth-server';
import { isDatabaseConfigured, pool } from '@/lib/db';

export async function POST(request: NextRequest) {
  if (!isDatabaseConfigured()) return NextResponse.json({ error: 'DATABASE_URL is not configured.' }, { status: 503 });
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    if (!['super_admin', 'admin'].includes(user.role)) return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 });

    const { name } = await request.json();
    if (name !== 'clean_expired_locks') return NextResponse.json({ error: 'Unknown database function.' }, { status: 404 });
    await pool.query('SELECT clean_expired_locks()');
    return NextResponse.json({ data: null });
  } catch {
    return NextResponse.json({ error: 'Database request failed.' }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { isDatabaseConfigured, pool } from '@/lib/db';
import { hashSessionToken, SESSION_COOKIE } from '@/lib/auth-server';

export async function POST(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (token && isDatabaseConfigured()) {
    try {
      await pool.query('DELETE FROM user_sessions WHERE token_hash = $1', [hashSessionToken(token)]);
    } catch {
      // The browser session is cleared even when the database is unavailable.
    }
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 0 });
  return response;
}

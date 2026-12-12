import type { SystemRole } from './types-extended';

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 72;
export const SESSION_COOKIE = 'mmbus_session';
export const SESSION_MAX_AGE = 7 * 24 * 60 * 60;

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: SESSION_MAX_AGE,
  };
}

export function isValidPassword(password: string): boolean {
  return password.length >= PASSWORD_MIN_LENGTH && password.length <= PASSWORD_MAX_LENGTH;
}

export function getRoleDestination(role: SystemRole): '/' | '/admin/dashboard' | '/operator/dashboard' | '/agent/dashboard' {
  if (role === 'super_admin' || role === 'admin') return '/admin/dashboard';
  if (role === 'operator_admin' || role === 'operator_staff') return '/operator/dashboard';
  if (role === 'agent_admin' || role === 'agent_staff') return '/agent/dashboard';
  return '/';
}

export function isSessionActive(expiresAt: string | Date, now: Date = new Date()): boolean {
  const expires = expiresAt instanceof Date ? expiresAt : new Date(expiresAt);
  return Number.isFinite(expires.getTime()) && expires.getTime() > now.getTime();
}

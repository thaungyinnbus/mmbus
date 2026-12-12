import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  getRoleDestination,
  isSessionActive,
  isValidPassword,
  sessionCookieOptions,
} from '../lib/auth-policy';

test('password policy accepts only 10 through 72 characters', () => {
  assert.equal(PASSWORD_MIN_LENGTH, 10);
  assert.equal(PASSWORD_MAX_LENGTH, 72);
  assert.equal(isValidPassword('password1'), false);
  assert.equal(isValidPassword('password12'), true);
  assert.equal(isValidPassword('a'.repeat(72)), true);
  assert.equal(isValidPassword('a'.repeat(73)), false);
});

test('role destinations follow the portal role mapping', () => {
  assert.equal(getRoleDestination('super_admin'), '/admin/dashboard');
  assert.equal(getRoleDestination('admin'), '/admin/dashboard');
  assert.equal(getRoleDestination('operator_admin'), '/operator/dashboard');
  assert.equal(getRoleDestination('operator_staff'), '/operator/dashboard');
  assert.equal(getRoleDestination('agent_admin'), '/agent/dashboard');
  assert.equal(getRoleDestination('agent_staff'), '/agent/dashboard');
  assert.equal(getRoleDestination('customer'), '/');
});

test('expired and invalid session timestamps are rejected', () => {
  const now = new Date('2026-12-12T12:00:00.000Z');
  assert.equal(isSessionActive('2026-12-12T11:59:59.999Z', now), false);
  assert.equal(isSessionActive('2026-12-12T12:00:00.000Z', now), false);
  assert.equal(isSessionActive('2026-12-12T12:00:00.001Z', now), true);
  assert.equal(isSessionActive('not-a-date', now), false);
});

test('session cookies remain HttpOnly, SameSite lax, and seven-day capped', () => {
  const options = sessionCookieOptions();
  assert.equal(options.httpOnly, true);
  assert.equal(options.sameSite, 'lax');
  assert.equal(options.path, '/');
  assert.equal(options.maxAge, 7 * 24 * 60 * 60);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getTenantScope,
  hasPermission,
  requireOwnership,
  requirePermission,
  requireRole,
  ROLE_PERMISSIONS,
  type AuthenticatedUser,
} from '../lib/rbac';

function user(role: AuthenticatedUser['role'], id = 'user-1', operatorId: string | null = null, agentId: string | null = null): AuthenticatedUser {
  return { id, role, operatorId, agentId };
}

test('super_admin and admin permission sets are distinct', () => {
  assert.equal(hasPermission(user('super_admin'), 'gateways.manage'), true);
  assert.equal(hasPermission(user('admin'), 'gateways.manage'), false);
  assert.equal(hasPermission(user('super_admin'), 'audit.view'), true);
  assert.equal(hasPermission(user('admin'), 'audit.view'), false);
  assert.equal(hasPermission(user('admin'), 'cms.manage'), false);
  assert.equal(ROLE_PERMISSIONS.admin.includes('gateways.manage'), false);
});

test('operator and agent users receive only their portal permissions', () => {
  assert.equal(hasPermission(user('operator_admin'), 'trips.manage'), true);
  assert.equal(hasPermission(user('operator_staff'), 'trips.manage'), false);
  assert.equal(hasPermission(user('agent_admin'), 'bookings.manage'), true);
  assert.equal(hasPermission(user('agent_staff'), 'bookings.manage'), true);
  assert.equal(hasPermission(user('customer'), 'bookings.own'), true);
  assert.equal(hasPermission(user('customer'), 'bookings.manage'), false);
});

test('privilege escalation is rejected', () => {
  assert.throws(() => requirePermission(user('admin'), 'gateways.manage'), /FORBIDDEN/);
  assert.throws(() => requireRole(user('customer'), ['admin', 'super_admin']), /FORBIDDEN/);
  assert.throws(() => requirePermission(user('agent_staff'), 'users.manage'), /FORBIDDEN/);
});

test('operator tenant scope is enforced in SQL column/value terms', () => {
  const operator = user('operator_admin', 'staff-1', 'operator-42');
  assert.deepEqual(getTenantScope(operator, 'bookings'), { column: 'operator_id', value: 'operator-42' });
  assert.deepEqual(getTenantScope(operator, 'trips'), { column: 'operator_id', value: 'operator-42' });
  assert.throws(() => getTenantScope(operator, 'wallets'), /FORBIDDEN/);
});

test('agent tenant scope is enforced in SQL column/value terms', () => {
  const agent = user('agent_staff', 'staff-2', null, 'agent-77');
  assert.deepEqual(getTenantScope(agent, 'bookings'), { column: 'agent_id', value: 'agent-77' });
  assert.deepEqual(getTenantScope(agent, 'wallets'), { column: 'agent_id', value: 'agent-77' });
  assert.throws(() => getTenantScope(agent, 'operators'), /FORBIDDEN/);
});

test('customer ownership is enforced and cross-user access is rejected', () => {
  const customer = user('customer', 'customer-1');
  assert.equal(requireOwnership(customer, 'customer-1').id, 'customer-1');
  assert.throws(() => requireOwnership(customer, 'customer-2'), /FORBIDDEN/);
  assert.deepEqual(getTenantScope(customer, 'wallets'), { column: 'user_id', value: 'customer-1' });
  assert.throws(() => getTenantScope(customer, 'bookings'), /FORBIDDEN/);
});

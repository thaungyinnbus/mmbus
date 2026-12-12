import type { SystemRole } from './types-extended';

export type Permission =
  | 'dashboard.view'
  | 'users.view'
  | 'users.manage'
  | 'operators.view'
  | 'operators.manage'
  | 'agents.view'
  | 'agents.manage'
  | 'trips.view'
  | 'trips.manage'
  | 'buses.view'
  | 'buses.manage'
  | 'bookings.view'
  | 'bookings.manage'
  | 'bookings.own'
  | 'refunds.view'
  | 'refunds.manage'
  | 'wallets.view'
  | 'wallets.manage'
  | 'wallet.own'
  | 'payments.view'
  | 'payments.manage'
  | 'gateways.manage'
  | 'commissions.view'
  | 'commissions.manage'
  | 'reports.view'
  | 'cms.manage'
  | 'notifications.manage'
  | 'audit.view'
  | 'settings.view'
  | 'settings.manage';

export const ROLE_PERMISSIONS: Record<SystemRole, readonly Permission[]> = {
  super_admin: [
    'dashboard.view', 'users.view', 'users.manage', 'operators.view', 'operators.manage',
    'agents.view', 'agents.manage', 'trips.view', 'trips.manage', 'buses.view', 'buses.manage',
    'bookings.view', 'bookings.manage', 'refunds.view', 'refunds.manage', 'wallets.view',
    'wallets.manage', 'payments.view', 'payments.manage', 'gateways.manage',
    'commissions.view', 'commissions.manage', 'reports.view', 'cms.manage',
    'notifications.manage', 'audit.view', 'settings.view', 'settings.manage',
  ],
  admin: [
    'dashboard.view', 'users.view', 'users.manage', 'operators.view', 'operators.manage',
    'trips.view', 'trips.manage', 'buses.view', 'buses.manage', 'bookings.view',
    'bookings.manage', 'refunds.view', 'refunds.manage', 'wallets.view', 'payments.view',
    'payments.manage', 'commissions.view', 'reports.view', 'settings.view',
  ],
  operator_admin: [
    'dashboard.view', 'operators.view', 'trips.view', 'trips.manage', 'buses.view',
    'buses.manage', 'bookings.view', 'bookings.manage', 'reports.view', 'wallets.view',
  ],
  operator_staff: [
    'dashboard.view', 'operators.view', 'trips.view', 'buses.view', 'bookings.view',
  ],
  agent_admin: [
    'dashboard.view', 'agents.view', 'trips.view', 'bookings.view', 'bookings.manage',
    'wallets.view', 'wallet.own', 'commissions.view', 'reports.view',
  ],
  agent_staff: [
    'dashboard.view', 'agents.view', 'trips.view', 'bookings.view', 'bookings.manage',
    'wallet.own', 'commissions.view',
  ],
  customer: ['bookings.own', 'wallet.own'],
};

export type AuthenticatedUser = {
  id: string;
  role: SystemRole;
  operatorId: string | null;
  agentId: string | null;
};

export function hasPermission(user: AuthenticatedUser | null, permission: Permission): boolean {
  return !!user && ROLE_PERMISSIONS[user.role].includes(permission);
}

export function hasRole(user: AuthenticatedUser | null, roles: readonly SystemRole[]): boolean {
  return !!user && roles.includes(user.role);
}

export function requirePermission(user: AuthenticatedUser | null, permission: Permission): AuthenticatedUser {
  if (!user) throw new Error('UNAUTHORIZED');
  if (!hasPermission(user, permission)) throw new Error('FORBIDDEN');
  return user;
}

export function requireRole(user: AuthenticatedUser | null, roles: readonly SystemRole[]): AuthenticatedUser {
  if (!user) throw new Error('UNAUTHORIZED');
  if (!hasRole(user, roles)) throw new Error('FORBIDDEN');
  return user;
}

export function requireOperatorAccess(user: AuthenticatedUser | null): string {
  requireRole(user, ['super_admin', 'admin', 'operator_admin', 'operator_staff']);
  if (user?.role === 'super_admin' || user?.role === 'admin') return '';
  if (!user?.operatorId) throw new Error('NO_OPERATOR');
  return user.operatorId;
}

export function requireAgentAccess(user: AuthenticatedUser | null): string {
  requireRole(user, ['super_admin', 'admin', 'agent_admin', 'agent_staff']);
  if (user?.role === 'super_admin' || user?.role === 'admin') return '';
  if (!user?.agentId) throw new Error('NO_AGENT');
  return user.agentId;
}

export function requireOwnership(user: AuthenticatedUser | null, ownerUserId: string): AuthenticatedUser {
  const authenticated = requireRole(user, ['customer']);
  if (authenticated.id !== ownerUserId) throw new Error('FORBIDDEN');
  return authenticated;
}

export function getTenantScope(
  user: AuthenticatedUser,
  table: string,
): { column: string; value: string } | null {
  if (user.role === 'super_admin' || user.role === 'admin') return null;
  if (['operator_admin', 'operator_staff'].includes(user.role)) {
    if (!['operators', 'buses', 'trips', 'bookings'].includes(table)) throw new Error('FORBIDDEN');
    if (!user.operatorId) throw new Error('NO_OPERATOR');
    return { column: table === 'operators' ? 'id' : 'operator_id', value: user.operatorId };
  }
  if (['agent_admin', 'agent_staff'].includes(user.role)) {
    if (!['agents', 'agent_users', 'bookings', 'wallets'].includes(table)) throw new Error('FORBIDDEN');
    if (!user.agentId) throw new Error('NO_AGENT');
    return { column: table === 'agents' ? 'id' : 'agent_id', value: user.agentId };
  }
  if (user.role === 'customer') {
    if (table === 'wallets') return { column: 'user_id', value: user.id };
    throw new Error('FORBIDDEN');
  }
  throw new Error('FORBIDDEN');
}

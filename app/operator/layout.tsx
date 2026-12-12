import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth-server';
import { requireRole } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

export default async function OperatorLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  try {
    requireRole(user, ['operator_admin', 'operator_staff']);
  } catch {
    redirect(user ? '/' : '/login');
  }
  return <>{children}</>;
}

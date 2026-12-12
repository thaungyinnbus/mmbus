import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth-server';
import { requireRole } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  try {
    requireRole(user, ['super_admin', 'admin']);
  } catch {
    redirect(user ? '/' : '/login');
  }
  return <>{children}</>;
}

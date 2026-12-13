import { requireRole } from '@/lib/guard';
import { redirect } from 'next/navigation';

export const metadata = { robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  try {
    await requireRole(['OWNER', 'MANAGER', 'STAFF']);
  } catch {
    redirect('/staff/login');
  }
  return <div className="min-h-screen bg-gray-50">{children}</div>;
}

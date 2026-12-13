import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/session';
import AdminNav from '@/components/AdminNav';

export const metadata = { robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user || user.role === 'customer') redirect('/staff/login');
  return (
    <div dir="rtl" className="flex min-h-screen">
      <AdminNav role={user.role} />
      <main className="flex-1 p-4">{children}</main>
    </div>
  );
}

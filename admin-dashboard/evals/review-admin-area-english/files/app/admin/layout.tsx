'use client';

import { SessionProvider, useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

function Guard({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (status === 'loading') return;
    const role = (session?.user as { role?: string } | undefined)?.role;
    if (role !== 'admin' && role !== 'staff') router.push('/');
  }, [session, status, router]);
  return <>{children}</>;
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <Guard>
        <nav className="flex gap-4 p-4">
          <a href="/admin">Dashboard</a>
          <a href="/admin/orders">Orders</a>
        </nav>
        {children}
      </Guard>
    </SessionProvider>
  );
}

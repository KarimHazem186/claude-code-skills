import { requireRole } from '@/lib/guard';
import { prisma } from '@/lib/db';

export const metadata = { robots: { index: false, follow: false } };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireRole(['owner', 'manager']);
  const page = Math.max(0, Number((await searchParams).page ?? 0));
  const customers = await prisma.user.findMany({
    where: { role: 'customer' },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 25,
    skip: page * 25,
    select: { id: true, name: true, createdAt: true, _count: { select: { orders: true } } },
  });
  return (
    <main dir="rtl" className="p-6">
      <h1 className="text-xl font-bold">العملاء</h1>
      <ul>
        {customers.map((c) => (
          <li key={c.id}>
            {c.name ?? '—'} · {c._count.orders} أوردر
          </li>
        ))}
      </ul>
    </main>
  );
}

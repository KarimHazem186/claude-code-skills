import { requireRole } from '@/lib/guard';
import { prisma } from '@/lib/db';

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireRole(['OWNER', 'MANAGER', 'STAFF']);
  const page = Math.max(0, Number((await searchParams).page ?? 0));
  const [products, total] = await Promise.all([
    prisma.product.findMany({
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: 25,
      skip: page * 25,
      select: { id: true, name: true, priceCents: true, stock: true },
    }),
    prisma.product.count(),
  ]);
  return (
    <main className="p-6">
      <h1 className="text-xl font-bold">Products ({total})</h1>
      <table className="mt-4 w-full">
        <tbody>
          {products.map((p) => (
            <tr key={p.id}>
              <td>{p.name}</td>
              <td>{(p.priceCents / 100).toFixed(2)} EGP</td>
              <td>{p.stock}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}

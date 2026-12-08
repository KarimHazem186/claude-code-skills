import Link from 'next/link';
import { prisma } from '@/lib/db';

export async function RelatedProducts({ excludeId }: { excludeId: number }) {
  const items = await prisma.product.findMany({ where: { published: true, deletedAt: null, NOT: { id: excludeId } }, take: 4 });
  return (
    <ul className="grid grid-cols-4 gap-4">
      {items.map((p) => (
        <li key={p.id}>
          <Link href={`/product?id=${p.id}`}>{p.name}</Link>
        </li>
      ))}
    </ul>
  );
}

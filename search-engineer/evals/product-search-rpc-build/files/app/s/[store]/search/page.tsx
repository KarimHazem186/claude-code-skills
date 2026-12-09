import { notFound } from 'next/navigation';
import { getStoreBySlug } from '@/lib/stores';
import { searchProducts } from '@/lib/search';

export default async function SearchPage({ params, searchParams }: {
  params: Promise<{ store: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const { store: slug } = await params;
  const { q = '' } = await searchParams;
  const store = await getStoreBySlug(slug);
  if (!store) notFound();

  const products = q ? await searchProducts(store.id, q) : [];

  return (
    <main className="p-6">
      <form method="get"><input name="q" defaultValue={q} className="border rounded px-3 py-2" /></form>
      <ul className="grid grid-cols-3 gap-4 mt-4">
        {products.map((p) => (
          <li key={p.id}>
            <p>{p.title}</p>
            {p.title_en && <p className="text-sm text-gray-500">{p.title_en}</p>}
            <p>{(p.price_cents / 100).toFixed(2)} EGP</p>
          </li>
        ))}
      </ul>
    </main>
  );
}

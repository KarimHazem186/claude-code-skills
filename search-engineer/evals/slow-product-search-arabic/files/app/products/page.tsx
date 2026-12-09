'use client';
import { useState } from 'react';

type Product = { id: number; name: string; price_cents: number; image_url: string | null };

export default function ProductsPage() {
  const [q, setQ] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [count, setCount] = useState(0);

  async function onType(value: string) {
    setQ(value);
    const res = await fetch(`/api/products/search?q=${encodeURIComponent(value)}`);
    const json = await res.json();
    setProducts(json.products ?? []);
    setCount(json.count ?? 0);
  }

  return (
    <main dir="rtl" className="p-6">
      <input value={q} onChange={(e) => onType(e.target.value)} placeholder="ابحث عن منتج" className="border rounded px-3 py-2 w-full" />
      <p className="my-2 text-sm text-gray-500">عدد النتائج: {count}</p>
      <ul className="grid grid-cols-4 gap-4">
        {products.map((p) => (
          <li key={p.id} className="border rounded p-2">
            {p.image_url && <img src={p.image_url} alt={p.name} />}
            <p>{p.name}</p>
            <p>{(p.price_cents / 100).toFixed(2)} ج.م</p>
          </li>
        ))}
      </ul>
    </main>
  );
}

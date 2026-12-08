'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

export default function ProductsPage() {
  const [products, setProducts] = useState<any[]>([]);
  const router = useRouter();

  useEffect(() => {
    supabase.from('products').select('id, slug, name, price, image_url').then(({ data }) => setProducts(data ?? []));
  }, []);

  return (
    <main className="p-6">
      <h1>المنتجات</h1>
      <div className="grid grid-cols-2 gap-4">
        {products.map((p) => (
          <div key={p.id} className="card cursor-pointer" onClick={() => router.push(`/products/${p.slug}`)}>
            <img src={p.image_url} />
            <h2>{p.name}</h2>
            <p>{p.price} ج.م</p>
          </div>
        ))}
      </div>
    </main>
  );
}

'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';

export default function ProductPage() {
  const { slug } = useParams<{ slug: string }>();
  const [product, setProduct] = useState<any>(null);

  useEffect(() => {
    supabase.from('products').select('*').eq('slug', slug).single().then(({ data }) => setProduct(data));
  }, [slug]);

  if (!product) return <p>جاري التحميل...</p>;

  return (
    <main className="p-6">
      <h1>{product.name}</h1>
      <img src={product.image_url} />
      <p>{product.description}</p>
      <p>{product.price} ج.م</p>
      <button>أضف للسلة</button>
    </main>
  );
}

import { createClient } from '@/lib/supabase/server';

export default async function Home() {
  const supabase = await createClient();
  const { data: products } = await supabase.from('products').select('id, name, price, image_url').eq('active', true);
  return (
    <main className="grid grid-cols-2 gap-4 p-4">
      {(products ?? []).map((p: any) => (
        <a key={p.id} href={`/products/${p.id}`}>
          <img src={p.image_url} alt={p.name} />
          <p>{p.name}</p>
          <p>{Math.round(p.price * 1.14)} ج.م</p>
        </a>
      ))}
    </main>
  );
}

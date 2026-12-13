import { createClient } from '@/lib/supabase/server';

export default async function Menu() {
  const supabase = await createClient();
  const { data: items } = await supabase.from('menu_items').select('id,name_ar,price_piasters').eq('available', true).limit(200);
  return (
    <main dir="rtl" className="p-6">
      <h1 className="text-2xl font-bold">المنيو</h1>
      <ul>
        {(items ?? []).map((i) => (
          <li key={i.id}>
            {i.name_ar} — {(i.price_piasters / 100).toFixed(2)} ج.م
          </li>
        ))}
      </ul>
    </main>
  );
}

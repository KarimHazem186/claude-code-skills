import { createClient } from '@/lib/supabase/server';

export default async function Home() {
  const supabase = await createClient();
  const { data: cleaners } = await supabase.from('cleaners').select('id, name, area, rating').limit(20);
  return (
    <main dir="rtl" className="p-6">
      <h1 className="text-2xl font-bold">احجز عاملة نظافة موثوقة</h1>
      <ul>{cleaners?.map((c) => <li key={c.id}>{c.name} — {c.area} — {c.rating}</li>)}</ul>
    </main>
  );
}

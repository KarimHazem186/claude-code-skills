import { createClient } from '@/lib/supabase/server';

export default async function CourtsPage() {
  const supabase = await createClient();
  const { data: courts } = await supabase.from('courts').select('id, name, hourly_price_piasters').order('name');

  return (
    <main dir="rtl">
      <h1>الملاعب</h1>
      <ul>
        {courts?.map((c) => (
          <li key={c.id}>
            {c.name}: {(c.hourly_price_piasters / 100).toLocaleString('ar-EG')} جنيه في الساعة
          </li>
        ))}
      </ul>
    </main>
  );
}

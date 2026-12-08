import { createClient } from '@/lib/supabase/server';

export default async function AdminOrders() {
  const supabase = await createClient();
  const { data: orders } = await supabase.from('orders').select('*').order('created_at', { ascending: false }).limit(100);
  return (
    <table>
      <tbody>
        {(orders ?? []).map((o: any) => (
          <tr key={o.id}>
            <td>{o.id}</td>
            <td>{o.phone}</td>
            <td>{o.total} ج.م</td>
            <td>{o.status === 'new' ? 'جديد' : o.status === 'shipped' ? 'اتشحن' : o.status === 'done' ? 'اتسلم' : o.status}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

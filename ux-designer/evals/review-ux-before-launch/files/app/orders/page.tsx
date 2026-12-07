import { createClient } from '@/lib/supabase/server';
import OrdersTable from './OrdersTable';

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const supabase = await createClient();
  let query = supabase.from('orders').select('id, number, customer, total_cents, status, created_at').order('created_at', { ascending: false }).limit(50);
  if (q) query = query.ilike('customer', `%${q}%`);
  const { data: orders, error } = await query;

  return (
    <main className="p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Orders</h1>
        <form>
          <input name="q" defaultValue={q} placeholder="Search customers" className="rounded border px-3 py-2 outline-none" />
        </form>
      </div>
      {error && <p className="text-red-600">{error.message}</p>}
      {orders && orders.length > 0 && <OrdersTable orders={orders} />}
    </main>
  );
}

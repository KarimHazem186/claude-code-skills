import { createClient } from './supabase/server';

export type Customer = { id: string; full_name: string; phone: string; city: string | null };

export async function searchCustomers(storeId: string, q: string): Promise<Customer[]> {
  const supabase = await createClient();
  let query = supabase
    .from('customers')
    .select('id, full_name, phone, city')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false })
    .limit(25);

  if (q.trim()) {
    query = query.ilike('full_name', `%${q.trim()}%`);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

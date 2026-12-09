import { redirect } from 'next/navigation';
import { createClient } from './supabase/server';

export async function requireStaff() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: staff } = await supabase.from('staff').select('user_id, store_id').eq('user_id', user.id).single();
  if (!staff) redirect('/login');
  return staff;
}

import { createClient } from './supabase/server';

export async function getStoreBySlug(slug: string) {
  const supabase = await createClient();
  const { data } = await supabase.from('stores').select('id, name, slug').eq('slug', slug).single();
  return data;
}

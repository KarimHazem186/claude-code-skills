import { supabase } from './supabase';

export async function searchProducts(q: string) {
  const { data, error } = await supabase
    .from('products')
    .select('id, title, price_cents, image_url')
    .eq('is_published', true)
    .ilike('title', `%${q}%`)
    .limit(24);
  if (error) throw error;
  return data ?? [];
}

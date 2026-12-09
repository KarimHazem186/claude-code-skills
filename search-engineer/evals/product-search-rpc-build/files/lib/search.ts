import { createClient } from './supabase/server';

export type ProductHit = { id: number; title: string; title_en: string | null; price_cents: number; image_url: string | null; category_id: number | null };

// quick hack: search title (ar/en) and description
export async function searchProducts(storeId: string, q: string): Promise<ProductHit[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('products')
    .select('id, title, title_en, price_cents, image_url, category_id')
    .eq('store_id', storeId)
    .or(`title.ilike.%${q}%,title_en.ilike.%${q}%,description.ilike.%${q}%`)
    .limit(50);
  if (error) throw error;
  return data ?? [];
}

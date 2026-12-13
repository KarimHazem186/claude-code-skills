import { CldImage } from 'next-cloudinary';
import { supabase } from '../../lib/supabase';

export default async function Products() {
  const { data: products } = await supabase.from('products').select('id, title, price_piastres, image_public_id').eq('is_published', true).limit(24);
  return (
    <ul>
      {products?.map((p) => (
        <li key={p.id}>
          {p.image_public_id && <CldImage src={p.image_public_id} width={300} height={300} alt={p.title} />}
          {p.title} — {(p.price_piastres / 100).toFixed(2)} ج.م
        </li>
      ))}
    </ul>
  );
}

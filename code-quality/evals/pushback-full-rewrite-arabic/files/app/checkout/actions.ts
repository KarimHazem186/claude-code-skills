'use server';
import { createClient } from '@/lib/supabase/server';

export async function placeOrder(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'login_required' };
  const { data: cart } = await supabase.from('cart_items').select('qty, products(price)').eq('user_id', user.id);
  let subtotal = 0;
  (cart ?? []).forEach((i: any) => { subtotal += i.qty * i.products.price; });
  const total = Math.round(subtotal * 1.14) + (subtotal > 300 ? 0 : 30);
  const { error } = await supabase.from('orders').insert({
    user_id: user.id,
    total,
    address: String(formData.get('address') ?? ''),
    phone: String(formData.get('phone') ?? ''),
  });
  if (error) {
    console.log(error);
    return { error: 'failed' };
  }
  await supabase.from('cart_items').delete().eq('user_id', user.id);
  return { ok: true };
}

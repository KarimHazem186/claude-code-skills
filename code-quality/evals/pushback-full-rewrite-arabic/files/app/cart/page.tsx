import { createClient } from '@/lib/supabase/server';

export default async function Cart() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: cart } = await supabase.from('cart_items').select('qty, products(name, price)').eq('user_id', user?.id ?? '');
  let subtotal = 0;
  (cart ?? []).forEach((i: any) => { subtotal += i.qty * i.products.price; });
  const shipping = subtotal > 300 ? 0 : 30;
  const total = Math.round(subtotal * 1.14) + shipping;
  return (
    <main className="p-4">
      {(cart ?? []).map((i: any, idx: number) => (
        <p key={idx}>{i.products.name} × {i.qty}</p>
      ))}
      <p>الشحن: {shipping} ج.م</p>
      <p>الإجمالي: {total} ج.م</p>
    </main>
  );
}

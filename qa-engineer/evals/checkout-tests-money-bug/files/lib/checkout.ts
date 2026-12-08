export type CartItem = { productId: string; price: number; qty: number }; // price in piastres
export type Coupon = { code: string; percent?: number; amount?: number };

export const VAT = 0.14;
export const SHIPPING = 5000;
export const FREE_SHIPPING_FROM = 100000;

export function subtotal(items: CartItem[]): number {
  return items.reduce((sum, i) => sum + i.price * i.qty, 0);
}

export function calculateTotal(items: CartItem[], coupon?: Coupon | null) {
  const sub = subtotal(items);
  let total = sub * (1 + VAT);
  if (coupon?.percent) total = total - (total * coupon.percent) / 100;
  if (coupon?.amount) total = total - coupon.amount;
  const shipping = sub > FREE_SHIPPING_FROM ? 0 : SHIPPING;
  return { subtotal: sub, shipping, total: total + shipping };
}

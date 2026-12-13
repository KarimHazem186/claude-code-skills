// Fixed in b81c4f3: percentage coupons apply to the subtotal only (before VAT and shipping).
export type Line = { unitPricePiasters: number; qty: number };
export type CouponRule = { kind: 'percent' | 'fixed'; value: number } | null;

const VAT_RATE = 14; // percent, prices shown excluding VAT

export function computeTotals(lines: Line[], coupon: CouponRule, shippingPiasters: number) {
  const subtotal = lines.reduce((s, l) => s + l.unitPricePiasters * l.qty, 0);
  let discount = 0;
  if (coupon?.kind === 'percent') discount = Math.round((subtotal * coupon.value) / 100);
  if (coupon?.kind === 'fixed') discount = Math.min(coupon.value, subtotal);
  const vat = Math.round(((subtotal - discount) * VAT_RATE) / 100);
  const total = subtotal - discount + vat + shippingPiasters;
  return { subtotal, discount, vat, shipping: shippingPiasters, total };
}

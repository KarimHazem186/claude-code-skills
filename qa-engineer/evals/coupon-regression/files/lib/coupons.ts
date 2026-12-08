export type Coupon = {
  code: string;
  percent: number;        // 0-100
  maxPerUser: number;     // how many times one customer may use it
  minSubtotal: number;    // piastres
  expiresAt: Date;
};

export type CouponCheck = { ok: true; discount: number } | { ok: false; reason: 'expired' | 'used' | 'min_subtotal' };

export function checkCoupon(
  coupon: Coupon,
  ctx: { subtotal: number; usedByUser: number },
  now: Date = new Date(),
): CouponCheck {
  if (now > coupon.expiresAt) return { ok: false, reason: 'expired' };
  if (ctx.usedByUser > coupon.maxPerUser) return { ok: false, reason: 'used' };
  if (ctx.subtotal < coupon.minSubtotal) return { ok: false, reason: 'min_subtotal' };
  return { ok: true, discount: Math.round((ctx.subtotal * coupon.percent) / 100) };
}

import { it, expect } from 'vitest';
import { checkCoupon } from './coupons';

it('accepts a valid coupon', () => {
  const coupon = { code: 'WELCOME50', percent: 50, maxPerUser: 1, minSubtotal: 0, expiresAt: new Date('2030-01-01') };
  const res = checkCoupon(coupon, { subtotal: 10000, usedByUser: 0 });
  expect(res.ok).toBe(true);
});

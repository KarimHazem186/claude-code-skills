import { describe, it, expect } from 'vitest';
import { computeTotals } from '../lib/pricing';

describe('computeTotals', () => {
  it('applies a percent coupon to the subtotal only (regression for the Dec 9-12 bug)', () => {
    const t = computeTotals([{ unitPricePiasters: 100000, qty: 1 }], { kind: 'percent', value: 10 }, 5000);
    expect(t).toEqual({ subtotal: 100000, discount: 10000, vat: 12600, shipping: 5000, total: 107600 });
  });
});

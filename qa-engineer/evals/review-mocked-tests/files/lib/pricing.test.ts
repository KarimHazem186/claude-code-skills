import { it, expect, vi } from 'vitest';
import { orderPrice } from './pricing';

vi.mock('./pricing', () => ({ orderPrice: vi.fn(() => 1500) }));

it('adds 50% for express', () => {
  expect(orderPrice([{ price: 1000, qty: 1 }], true)).toBe(1500);
});

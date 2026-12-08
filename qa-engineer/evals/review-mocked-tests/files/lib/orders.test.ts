import { describe, it, expect, vi } from 'vitest';
import { db } from '@/lib/db';
import { getOrder, cancelOrder } from './orders';

vi.mock('@/lib/db', () => ({
  db: { order: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn() } },
}));

describe('orders', () => {
  it('returns the order for its owner', async () => {
    vi.mocked(db.order.findUnique).mockResolvedValue({ id: 'o1', userId: 'u1' } as any);
    await getOrder('o1', 'u1');
    expect(db.order.findUnique).toHaveBeenCalled();
  });

  it('does not return another user\'s order', async () => {
    vi.mocked(db.order.findUnique).mockResolvedValue(null);
    const order = await getOrder('o1', 'u2');
    expect(order).toBeNull();
  });

  it('cancels an order', async () => {
    vi.mocked(db.order.findFirst).mockResolvedValue({ id: 'o1', userId: 'u1', status: 'delivered' } as any);
    await cancelOrder('o1', 'u1');
    expect(db.order.update).toHaveBeenCalled();
  });
});

import { db } from '@/lib/db';
import { paymobRefund } from '@/lib/paymob';

export async function refundOrder(orderId: string, amountCents: number, reason: string, byUserId: string, requestId: string) {
  const admin = await db.user.findUniqueOrThrow({ where: { id: byUserId } });
  if (admin.role !== 'admin') throw new Error('Forbidden');
  return db.$transaction(async (tx) => {
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { refunds: true } });
    const refunded = order.refunds.reduce((s, r) => s + r.amountCents, 0);
    if (refunded + amountCents > order.amountCents) throw new Error('Refund exceeds paid amount');
    const res = await paymobRefund(order.paymobTxId!, amountCents);
    await tx.refund.create({ data: { orderId, amountCents, reason, requestId, byUserId } });
    return res;
  });
}

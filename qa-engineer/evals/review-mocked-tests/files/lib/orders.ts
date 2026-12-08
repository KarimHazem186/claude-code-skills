import { db } from '@/lib/db';

export async function getOrder(orderId: string, userId: string) {
  return db.order.findUnique({ where: { id: orderId } });
}

export async function cancelOrder(orderId: string, userId: string) {
  const order = await db.order.findFirst({ where: { id: orderId, userId } });
  if (!order) return null;
  return db.order.update({ where: { id: orderId }, data: { status: 'cancelled', refunded: true } });
}

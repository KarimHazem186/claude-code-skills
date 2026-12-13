import { prisma } from './db';

// Orders and sales of "today" for the admin report
export async function todaysOrders() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const orders = await prisma.order.findMany({
    where: { createdAt: { gte: start } },
    orderBy: { createdAt: 'desc' },
  });
  const total = orders.reduce((sum, o) => sum + o.totalPiasters, 0);
  return { orders, total, day: start.toLocaleDateString() };
}

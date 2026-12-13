import { prisma } from '@/lib/db';
import { getCustomerId } from '@/lib/session';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const customerId = await getCustomerId();
  if (!customerId) return Response.json({ error: 'UNAUTHORIZED' }, { status: 401 });

  const order = await prisma.order.findUnique({ where: { id }, include: { items: true } });
  if (!order || order.customerId !== customerId) return Response.json({ error: 'NOT_FOUND' }, { status: 404 });
  if (order.status === 'shipped' || order.status === 'delivered') {
    return Response.json({ error: 'TOO_LATE' }, { status: 409 });
  }

  for (const item of order.items) {
    await prisma.product.update({
      where: { id: item.productId },
      data: { stock: { increment: item.quantity } },
    });
  }
  await prisma.order.update({ where: { id }, data: { status: 'cancelled' } });

  return Response.json({ ok: true });
}

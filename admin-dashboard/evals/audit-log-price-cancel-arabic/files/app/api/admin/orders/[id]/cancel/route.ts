import { requireRole, HttpError } from '@/lib/guard';
import { prisma } from '@/lib/db';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireRole(['OWNER', 'MANAGER']);
  } catch (e) {
    return new Response(null, { status: e instanceof HttpError ? e.status : 500 });
  }
  const { id } = await params;

  const order = await prisma.$transaction(async (tx) => {
    const current = await tx.order.findUniqueOrThrow({ where: { id }, include: { items: true } });
    if (current.status === 'CANCELLED' || current.status === 'DELIVERED') {
      throw new Error('cannot cancel');
    }
    for (const item of current.items) {
      await tx.product.update({ where: { id: item.productId }, data: { stock: { increment: item.quantity } } });
    }
    return tx.order.update({ where: { id }, data: { status: 'CANCELLED' }, select: { id: true, status: true } });
  });

  return Response.json(order);
}

import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireStaff } from '@/lib/auth';

const Body = z.object({
  lines: z.array(z.object({ productId: z.number().int(), qty: z.number().int().positive() })).min(1),
  method: z.enum(['cash', 'card', 'wallet']),
});

export async function POST(req: Request) {
  const staff = await requireStaff(['owner', 'manager', 'cashier']);
  const b = Body.parse(await req.json());
  const order = await prisma.$transaction(async (tx) => {
    let total = 0;
    for (const l of b.lines) {
      const p = await tx.product.findUniqueOrThrow({ where: { id: l.productId } });
      const r = await tx.product.updateMany({ where: { id: p.id, stock: { gte: l.qty } }, data: { stock: { decrement: l.qty } } });
      if (r.count !== 1) throw new Response(`Out of stock: ${p.name}`, { status: 409 });
      total += p.pricePiasters * l.qty;
    }
    const order = await tx.order.create({ data: { branchId: staff.branchId, cashierId: staff.id, totalPiasters: total } });
    await tx.payment.create({ data: { orderId: order.id, method: b.method, amountPiasters: total } });
    return order;
  });
  return Response.json({ id: order.id, total: order.totalPiasters }, { status: 201 });
}

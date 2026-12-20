import { prisma } from '@/lib/db';
import { requireStaff } from '@/lib/auth';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireStaff(['owner', 'manager']);
  const { id } = await params;
  const orderId = Number(id);
  const done = await prisma.$transaction(async (tx) => {
    const r = await tx.order.updateMany({ where: { id: orderId, status: 'paid' }, data: { status: 'refunded' } });
    if (r.count !== 1) return false;
    const pay = await tx.payment.findFirstOrThrow({ where: { orderId } });
    await tx.payment.create({ data: { orderId, method: pay.method, amountPiasters: -pay.amountPiasters } });
    return true;
  });
  return Response.json({ ok: done }, { status: done ? 200 : 409 });
}

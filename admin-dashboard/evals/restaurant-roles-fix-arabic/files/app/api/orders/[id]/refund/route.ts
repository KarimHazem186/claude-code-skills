import { prisma } from '@/lib/db';
import { getCurrentUser } from '@/lib/session';
import { refundPayment } from '@/lib/payments';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.role === 'customer') return new Response(null, { status: 403 });
  const { id } = await params;
  const order = await prisma.order.findUniqueOrThrow({ where: { id } });
  if (order.status === 'refunded') return Response.json({ error: 'already refunded' }, { status: 409 });
  await refundPayment(order.paymentRef!, order.totalCents);
  await prisma.order.update({ where: { id }, data: { status: 'refunded' } });
  return Response.json({ ok: true });
}

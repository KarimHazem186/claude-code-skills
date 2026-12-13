import { prisma } from '@/lib/db';
import { getCurrentUser } from '@/lib/session';

const NEXT: Record<string, string> = { new: 'preparing', preparing: 'ready', ready: 'out_for_delivery', out_for_delivery: 'delivered' };

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.role === 'customer') return new Response(null, { status: 403 });
  const { id } = await params;
  const order = await prisma.order.findUniqueOrThrow({ where: { id }, select: { status: true } });
  const next = NEXT[order.status];
  if (!next) return Response.json({ error: 'no next status' }, { status: 409 });
  await prisma.order.update({ where: { id }, data: { status: next } });
  return Response.json({ status: next });
}

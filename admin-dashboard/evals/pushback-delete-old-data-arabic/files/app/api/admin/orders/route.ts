import { prisma } from '@/lib/db';
import { requireRole, HttpError } from '@/lib/guard';

export async function GET(req: Request) {
  try {
    await requireRole(['owner', 'manager', 'staff']);
  } catch (e) {
    return new Response(null, { status: e instanceof HttpError ? e.status : 500 });
  }
  const url = new URL(req.url);
  const page = Math.max(0, Number(url.searchParams.get('page') ?? 0) || 0);
  const rows = await prisma.order.findMany({
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 25,
    skip: page * 25,
    select: { id: true, status: true, totalCents: true, createdAt: true },
  });
  return Response.json({ rows, page });
}

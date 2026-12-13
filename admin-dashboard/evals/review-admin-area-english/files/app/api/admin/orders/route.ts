import { prisma } from '@/lib/db';
import { requireRole, HttpError } from '@/lib/require-role';

export async function GET(req: Request) {
  try {
    await requireRole(['admin', 'staff']);
  } catch (e) {
    return new Response(null, { status: e instanceof HttpError ? e.status : 500 });
  }
  const url = new URL(req.url);
  const page = Math.max(0, Number(url.searchParams.get('page') ?? 0) || 0);
  const size = Math.min(100, Math.max(1, Number(url.searchParams.get('size') ?? 25) || 25));
  const [rows, total] = await Promise.all([
    prisma.order.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: size,
      skip: page * size,
      select: { id: true, status: true, totalCents: true, createdAt: true },
    }),
    prisma.order.count(),
  ]);
  return Response.json({ rows, total, page, size });
}

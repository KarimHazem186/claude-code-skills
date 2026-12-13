import { prisma } from '@/lib/db';
import { getCurrentUser } from '@/lib/session';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || (user.role !== 'admin' && user.role !== 'manager' && user.role !== 'owner')) {
    return new Response(null, { status: 403 });
  }
  const { id } = await params;
  const { role } = await req.json();
  await prisma.user.update({ where: { id }, data: { role } });
  return Response.json({ ok: true });
}

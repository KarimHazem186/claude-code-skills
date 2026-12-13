import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/db';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return new Response(null, { status: 401 });
  const { id } = await params;
  const body = await req.json();
  const user = await prisma.user.update({ where: { id }, data: { ...body } });
  return Response.json({ id: user.id, role: user.role });
}

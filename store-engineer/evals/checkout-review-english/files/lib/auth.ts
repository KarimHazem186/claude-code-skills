import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/options';
import { prisma } from './db';

export async function requireUser() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) throw new Response('Unauthorized', { status: 401 });
  const user = await prisma.user.findUnique({ where: { email: session.user.email } });
  if (!user) throw new Response('Unauthorized', { status: 401 });
  return user;
}

export async function requireStaff() {
  const user = await requireUser();
  if (user.role !== 'staff' && user.role !== 'owner') throw new Response('Forbidden', { status: 403 });
  return user;
}

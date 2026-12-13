import 'server-only';
import { auth } from '@/auth';
import { prisma } from '@/lib/db';

export class HttpError extends Error {
  constructor(public status: 401 | 403) {
    super(String(status));
  }
}

export async function requireRole(roles: string[]) {
  const session = await auth();
  if (!session?.user?.id) throw new HttpError(401);
  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { id: true, role: true } });
  if (!user || !roles.includes(user.role)) throw new HttpError(403);
  return user;
}

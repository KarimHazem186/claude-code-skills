import 'server-only';
import { getServerSession } from 'next-auth';
import { authOptions } from './auth';
import { prisma } from './db';

export class HttpError extends Error {
  constructor(public status: 401 | 403) {
    super(String(status));
  }
}

// Server-side guard: session from the cookie, current role from the database.
export async function requireRole(roles: string[]) {
  const session = await getServerSession(authOptions);
  const id = (session?.user as { id?: string } | undefined)?.id;
  if (!id) throw new HttpError(401);
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true, role: true } });
  if (!user || !roles.includes(user.role)) throw new HttpError(403);
  return user;
}

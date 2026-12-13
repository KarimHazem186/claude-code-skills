import 'server-only';
import { auth } from '@/auth';
import { prisma } from '@/lib/db';
import type { Role } from '@prisma/client';

export class HttpError extends Error {
  constructor(public status: 401 | 403) {
    super(String(status));
  }
}

// Reads the session on the server and the CURRENT role from the database.
export async function requireRole(roles: Role[]) {
  const session = await auth();
  if (!session?.user?.id) throw new HttpError(401);
  const staff = await prisma.user.findUnique({ where: { id: session.user.id }, select: { id: true, role: true } });
  if (!staff || !roles.includes(staff.role)) throw new HttpError(403);
  return staff;
}

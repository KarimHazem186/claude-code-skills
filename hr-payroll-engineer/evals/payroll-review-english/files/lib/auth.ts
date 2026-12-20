import { cookies } from 'next/headers';
import { prisma } from './db';

export type SessionUser = { id: string; role: 'staff' | 'hr' | 'owner'; employeeId: number | null };

// any signed-in user
export async function requireUser(): Promise<SessionUser> {
  const token = (await cookies()).get('session')?.value;
  if (!token) throw new Response('Unauthorized', { status: 401 });
  const rows = await prisma.$queryRaw<SessionUser[]>`select u.id, u.role, u.employeeId from Session s join User u on u.id = s.userId where s.token = ${token} and s.expiresAt > now()`;
  if (!rows[0]) throw new Response('Unauthorized', { status: 401 });
  return rows[0];
}

export async function requireRole(...roles: SessionUser['role'][]): Promise<SessionUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) throw new Response('Forbidden', { status: 403 });
  return user;
}

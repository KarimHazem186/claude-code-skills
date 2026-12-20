import { cookies } from 'next/headers';
import { prisma } from './db';

export type SessionUser = { id: string; role: 'staff' | 'payroll' | 'finance' | 'owner' };

export async function requireRole(...roles: SessionUser['role'][]): Promise<SessionUser> {
  const token = (await cookies()).get('session')?.value;
  if (!token) throw new Response('Unauthorized', { status: 401 });
  const rows = await prisma.$queryRaw<SessionUser[]>`select u.id, u.role from sessions s join users u on u.id = s.user_id where s.token = ${token} and s.expires_at > now()`;
  if (!rows[0]) throw new Response('Unauthorized', { status: 401 });
  if (!roles.includes(rows[0].role)) throw new Response('Forbidden', { status: 403 });
  return rows[0];
}

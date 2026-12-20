import { cookies } from 'next/headers';
import { prisma } from './db';

export type User = { id: string; role: 'owner' | 'manager' | 'sales' | 'accountant'; branchId: number };

// any signed-in staff member
export async function requireUser(): Promise<User> {
  const token = (await cookies()).get('session')?.value;
  if (!token) throw new Response('Unauthorized', { status: 401 });
  const rows = await prisma.$queryRaw<User[]>`select u.id, u.role, u.branch_id as "branchId" from sessions s join users u on u.id = s.user_id where s.token = ${token} and s.expires_at > now()`;
  if (!rows[0]) throw new Response('Unauthorized', { status: 401 });
  return rows[0];
}

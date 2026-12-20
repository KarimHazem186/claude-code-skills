import { cookies } from 'next/headers';
import { prisma } from './db';

export type Staff = { id: string; role: 'owner' | 'accountant' | 'cashier' };

export async function requireStaff(): Promise<Staff> {
  const token = (await cookies()).get('session')?.value;
  if (!token) throw new Response('Unauthorized', { status: 401 });
  const s = await prisma.$queryRaw<Staff[]>`select id, role from staff_sessions where token = ${token} and expires_at > now()`;
  if (!s[0]) throw new Response('Unauthorized', { status: 401 });
  return s[0];
}

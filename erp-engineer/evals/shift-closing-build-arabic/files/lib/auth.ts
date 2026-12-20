import { cookies } from 'next/headers';
import { prisma } from './db';

export type Staff = { id: string; role: 'owner' | 'manager' | 'cashier'; branchId: number };

export async function requireStaff(roles?: Staff['role'][]): Promise<Staff> {
  const token = (await cookies()).get('session')?.value;
  if (!token) throw new Response('Unauthorized', { status: 401 });
  const rows = await prisma.$queryRaw<Staff[]>`select s.id, s.role, s.branch_id as "branchId" from staff s join staff_sessions x on x.staff_id = s.id where x.token = ${token} and x.expires_at > now()`;
  const staff = rows[0];
  if (!staff) throw new Response('Unauthorized', { status: 401 });
  if (roles && !roles.includes(staff.role)) throw new Response('Forbidden', { status: 403 });
  return staff;
}

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { prisma } from './db';

export async function requireStaff() {
  const token = (await cookies()).get('staff_session')?.value;
  const s = token ? await prisma.staffSession.findUnique({ where: { token }, select: { staffId: true, expiresAt: true } }) : null;
  if (!s || s.expiresAt < new Date()) redirect('/staff/login');
  return s.staffId;
}

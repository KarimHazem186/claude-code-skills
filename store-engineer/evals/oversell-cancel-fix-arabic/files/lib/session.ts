import { cookies } from 'next/headers';
import { prisma } from './db';

// Returns the signed-in customer's id from the session cookie, or null.
export async function getCustomerId(): Promise<string | null> {
  const token = (await cookies()).get('session')?.value;
  if (!token) return null;
  const s = await prisma.session.findUnique({ where: { token }, select: { customerId: true, expiresAt: true } });
  return s && s.expiresAt > new Date() ? s.customerId : null;
}

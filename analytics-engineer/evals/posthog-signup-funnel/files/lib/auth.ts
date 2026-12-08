import { cookies } from 'next/headers';
import { db } from '@/lib/db';

export async function createSession(userId: string) {
  const s = await db.session.create({ data: { userId, expiresAt: new Date(Date.now() + 30 * 864e5) } });
  (await cookies()).set('sid', s.id, { httpOnly: true, secure: true, sameSite: 'lax', path: '/' });
}

export async function getSessionUser() {
  const sid = (await cookies()).get('sid')?.value;
  if (!sid) return null;
  const s = await db.session.findUnique({ where: { id: sid }, include: { user: true } });
  return s && s.expiresAt > new Date() ? s.user : null;
}

import { cookies } from 'next/headers';
import { db } from '@/lib/db';
export async function getSessionUser(): Promise<{ id: string; name: string; email: string; phone: string } | null> {
  const sid = (await cookies()).get('sid')?.value;
  if (!sid) return null;
  return (await (db as any).session.findUnique({ where: { id: sid }, include: { user: true } }))?.user ?? null;
}

import { cookies } from 'next/headers';
import { db } from '@/lib/db';

export async function POST() {
  const jar = await cookies();
  const sid = jar.get('sid')?.value;
  if (sid) await db.session.deleteMany({ where: { id: sid } });
  jar.delete('sid');
  return Response.redirect(new URL('/', process.env.APP_URL ?? 'http://localhost:3000'), 303);
}

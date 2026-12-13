import { cookies } from 'next/headers';
import { db } from './db';

export async function getSessionUser() {
  const id = (await cookies()).get('uid')?.value; // signed cookie, verified by middleware
  return id ? db.user.findUnique({ where: { id } }) : null;
}

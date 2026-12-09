import { db } from './db';
import { cookies } from 'next/headers';

export async function requireVendor() {
  const token = (await cookies()).get('sb-access-token')?.value;
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) throw new Response('Unauthorized', { status: 401 });
  const { data: vendor } = await db.from('vendors').select('id').eq('user_id', user.id).single();
  if (!vendor) throw new Response('Forbidden', { status: 403 });
  return vendor;
}

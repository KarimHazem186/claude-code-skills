import { cookies } from 'next/headers';
import { verifySession } from './session';

export async function requireUser() {
  const token = (await cookies()).get('session')?.value;
  const user = token ? await verifySession(token) : null;
  if (!user) throw new Response('Unauthorized', { status: 401 });
  return user; // { id: string, email: string }
}

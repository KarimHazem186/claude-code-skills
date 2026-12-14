import { cookies } from 'next/headers';

export async function requireReception() {
  const role = (await cookies()).get('role')?.value;
  if (role !== 'reception' && role !== 'admin') {
    throw new Response('Forbidden', { status: 403 });
  }
}

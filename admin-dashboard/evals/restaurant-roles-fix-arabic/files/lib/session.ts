import { auth } from '@/auth';

// Returns { id, role } from the JWT session, or null.
export async function getCurrentUser() {
  const session = await auth();
  if (!session?.user?.id) return null;
  return { id: session.user.id, role: (session.user as { role?: string }).role ?? 'customer' };
}

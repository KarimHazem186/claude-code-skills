import { db } from '@/lib/db';

export default async function BillingSuccess({ searchParams }: { searchParams: Promise<{ session_id?: string; uid?: string }> }) {
  const { session_id, uid } = await searchParams;
  if (session_id && uid) {
    await db.user.update({ where: { id: uid }, data: { plan: 'pro' } });
  }
  return <main className="p-8"><h1>Welcome to Pro!</h1></main>;
}

import { db } from '@/lib/db';

export async function POST(req: Request) {
  const event = await req.json();
  if (event.type === 'checkout.session.completed') {
    const s = event.data.object;
    await db.user.update({ where: { email: s.customer_details.email }, data: { plan: 'pro', stripeCustomerId: s.customer } });
  }
  return new Response('ok');
}

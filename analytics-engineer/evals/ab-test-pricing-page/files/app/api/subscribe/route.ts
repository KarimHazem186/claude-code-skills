import { db } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return new Response('unauthorized', { status: 401 });
  const { plan, price } = (await req.json()) as { plan: string; price: number };
  const sub = await db.subscription.create({ data: { userId: user.id, plan, amountCents: price * 100 } });
  const res = await fetch('https://accept.paymob.com/v1/intention/', {
    method: 'POST',
    headers: { Authorization: `Token ${process.env.PAYMOB_SECRET_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: price * 100, currency: 'EGP', payment_methods: [Number(process.env.PAYMOB_CARD_INTEGRATION_ID)], special_reference: sub.id }),
  });
  const { client_secret } = await res.json();
  return Response.json({ url: `https://accept.paymob.com/unifiedcheckout/?publicKey=${process.env.PAYMOB_PUBLIC_KEY}&clientSecret=${client_secret}` });
}

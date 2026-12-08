import { db } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return new Response('unauthorized', { status: 401 });
  const { items } = (await req.json()) as { items: { productId: string; quantity: number }[] };
  const products = await db.product.findMany({ where: { id: { in: items.map((i) => i.productId) } } });
  const totalCents = items.reduce((s, i) => s + (products.find((p) => p.id === i.productId)?.priceCents ?? 0) * i.quantity, 0);
  const order = await db.order.create({ data: { userId: user.id, totalCents, currency: 'EGP' } });

  const res = await fetch('https://accept.paymob.com/v1/intention/', {
    method: 'POST',
    headers: { Authorization: `Token ${process.env.PAYMOB_SECRET_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      amount: totalCents, currency: 'EGP', payment_methods: [Number(process.env.PAYMOB_CARD_INTEGRATION_ID)],
      special_reference: order.id, billing_data: { first_name: user.name, email: user.email, phone_number: user.phone },
    }),
  });
  const { client_secret } = await res.json();
  return Response.json({ url: `https://accept.paymob.com/unifiedcheckout/?publicKey=${process.env.PAYMOB_PUBLIC_KEY}&clientSecret=${client_secret}` });
}

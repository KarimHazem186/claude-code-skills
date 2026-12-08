'use server';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { db } from '@/lib/db';
import { getUser } from '@/lib/auth';

const Input = z.object({
  items: z.array(z.object({ productId: z.string(), quantity: z.number().int().min(1) })).min(1),
  method: z.enum(['card', 'wallet']),
});

export async function checkout(raw: unknown) {
  const user = await getUser();
  const { items, method } = Input.parse(raw);
  const products = await db.product.findMany({ where: { id: { in: items.map((i) => i.productId) } } });
  const lines = items.map((i) => {
    const p = products.find((p) => p.id === i.productId)!;
    return { productId: p.id, quantity: i.quantity, unitPriceCents: p.priceCents };
  });
  const totalCents = lines.reduce((s, l) => s + l.unitPriceCents * l.quantity, 0);
  const order = await db.order.create({ data: { userId: user.id, totalCents, items: { create: lines } } });

  const res = await fetch('https://accept.paymob.com/v1/intention/', {
    method: 'POST',
    headers: { Authorization: `Token ${process.env.PAYMOB_SECRET_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      amount: order.totalCents,
      currency: 'EGP',
      payment_methods: [Number(method === 'card' ? process.env.PAYMOB_CARD_INTEGRATION_ID : process.env.PAYMOB_WALLET_INTEGRATION_ID)],
      special_reference: order.id,
      billing_data: { first_name: user.name, last_name: '-', email: user.email, phone_number: user.phone },
      notification_url: `${process.env.APP_URL}/api/paymob/callback`,
      redirection_url: `${process.env.APP_URL}/checkout/success?order=${order.id}`,
    }),
  });
  const data = await res.json();
  redirect(`https://accept.paymob.com/unifiedcheckout/?publicKey=${process.env.NEXT_PUBLIC_PAYMOB_PUBLIC_KEY}&clientSecret=${data.client_secret}`);
}

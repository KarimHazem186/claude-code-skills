import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { calculateTotal } from '@/lib/checkout';

const Body = z.object({
  items: z.array(z.object({ productId: z.string(), qty: z.number().int().min(1) })).min(1),
  couponCode: z.string().optional(),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: 'invalid' }, { status: 400 });
  const products = await db.product.findMany({ where: { id: { in: parsed.data.items.map((i) => i.productId) } } });
  const items = parsed.data.items.map((i) => ({ productId: i.productId, qty: i.qty, price: products.find((p) => p.id === i.productId)!.price }));
  const coupon = parsed.data.couponCode ? await db.coupon.findUnique({ where: { code: parsed.data.couponCode } }) : null;
  const result = calculateTotal(items, coupon);
  const order = await db.order.create({ data: { total: result.total, status: 'pending' } });
  return NextResponse.json({ orderId: order.id, ...result });
}

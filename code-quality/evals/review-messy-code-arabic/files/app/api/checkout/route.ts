import { db } from '@/lib/db';
import { sendOrderEmail } from '@/lib/email';

export async function POST(req: Request) {
  const body: any = await req.json();
  const items = body.items as any[];

  // calculate total
  let subtotal = 0;
  for (const i of items) subtotal += i.price * i.qty;
  const discount = body.coupon === 'EID10' ? subtotal * 0.1 : 0;
  const shipping = subtotal > 1000 ? 0 : 50;
  const total = Math.round((subtotal - discount) * 1.14) + shipping;

  const order = await db.order.create({
    data: { email: body.email, total, coupon: body.coupon, items },
  });

  try {
    await sendOrderEmail(order as any);
  } catch (e) {}

  return Response.json({ id: order.id, total });
}

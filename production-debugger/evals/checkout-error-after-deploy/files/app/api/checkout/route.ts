import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { createPaymentKey } from '@/lib/paymob';
import { getSession } from '@/lib/session';

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { cartId } = await req.json();
  const order = await prisma.order.createFromCart(cartId, session.userId);
  try {
    const token = await createPaymentKey(order.id, order.totalPiasters);
    return NextResponse.json({ paymentToken: token });
  } catch (err) {
    console.error('checkout failed', { orderId: order.id, err });
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 });
  }
}

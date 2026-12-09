import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { verifyPaymobHmac } from '@/lib/paymob';

export async function POST(req: Request) {
  const url = new URL(req.url);
  const body = await req.json();
  const hmac = url.searchParams.get('hmac') ?? '';
  if (!verifyPaymobHmac(body.obj, hmac)) return NextResponse.json({ error: 'bad hmac' }, { status: 401 });

  const tx = body.obj;
  const order = await prisma.order.findUnique({ where: { paymobOrderId: String(tx.order.id) } });
  if (!order) return NextResponse.json({ ok: true });
  if (tx.success === true && tx.amount_cents === order.totalPiasters && order.status !== 'paid') {
    await prisma.order.update({ where: { id: order.id }, data: { status: 'paid' } });
  }
  return NextResponse.json({ ok: true });
}

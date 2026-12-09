import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { sendOrderEmail } from '@/lib/email';
import { createPaymobIntention } from '@/lib/paymob';

export async function POST(req: Request) {
  const { email, customerName, items } = await req.json();
  const books = await prisma.$queryRaw<{ id: string; title: string; price_piasters: number }[]>`select id, title, price_piasters from books where id = any(${items.map((i: any) => i.bookId)})`;
  const total = items.reduce((s: number, i: any) => s + (books.find((b) => b.id === i.bookId)?.price_piasters ?? 0) * i.qty, 0);

  const order = await prisma.order.create({
    data: {
      email,
      customerName,
      totalPiasters: total,
      items: { create: items.map((i: any) => { const b = books.find((x) => x.id === i.bookId)!; return { title: b.title, qty: i.qty, pricePiasters: b.price_piasters }; }) },
    },
  });

  await sendOrderEmail(order); // confirmation email

  const checkoutUrl = await createPaymobIntention(order);
  return NextResponse.json({ orderId: order.id, checkoutUrl });
}

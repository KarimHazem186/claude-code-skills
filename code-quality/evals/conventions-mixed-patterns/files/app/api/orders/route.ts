import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';

const CreateOrder = z.object({ customerId: z.string(), items: z.array(z.object({ productId: z.string(), qty: z.number().int().min(1) })) });

export async function GET() {
  const orders = await db.order.findMany({ take: 50, orderBy: { createdAt: 'desc' } });
  return NextResponse.json(orders);
}

export async function POST(req: Request) {
  const parsed = CreateOrder.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  const order = await db.order.create({ data: { customerId: parsed.data.customerId, items: parsed.data.items } });
  return NextResponse.json(order, { status: 201 });
}

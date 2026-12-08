import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export async function POST(req: Request) {
  const body = await req.json();
  const order = await db.order.create({
    data: { name: body.name, phone: body.phone, address: body.address, items: body.items, total: body.total },
  });
  return NextResponse.json({ id: order.id });
}

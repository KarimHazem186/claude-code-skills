import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';

export async function PATCH(req: Request) {
  await requireAdmin();
  const { id, pricePiasters } = await req.json();
  if (!Number.isInteger(pricePiasters) || pricePiasters <= 0) return NextResponse.json({ error: 'Invalid price' }, { status: 400 });
  const product = await prisma.product.update({ where: { id }, data: { pricePiasters } });
  return NextResponse.json({ product });
}

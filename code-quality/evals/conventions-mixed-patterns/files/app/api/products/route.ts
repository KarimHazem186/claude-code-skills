import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';

const CreateProduct = z.object({ name: z.string().min(2), price: z.number().positive() });

export async function GET() {
  return NextResponse.json(await db.product.findMany({ take: 100 }));
}

export async function POST(req: Request) {
  const parsed = CreateProduct.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  return NextResponse.json(await db.product.create({ data: parsed.data }), { status: 201 });
}

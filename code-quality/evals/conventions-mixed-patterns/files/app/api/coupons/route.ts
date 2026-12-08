import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';

const CheckCoupon = z.object({ code: z.string().min(3).max(20) });

export async function POST(req: Request) {
  const parsed = CheckCoupon.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  const coupon = await db.coupon.findUnique({ where: { code: parsed.data.code } });
  if (!coupon) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  return NextResponse.json(coupon);
}

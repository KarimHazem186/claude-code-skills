import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

// Linked from the confirmation message so customers can cancel without logging in.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await db.booking.update({ where: { id: Number(id) }, data: { status: 'cancelled' } });
  return NextResponse.json({ ok: true });
}

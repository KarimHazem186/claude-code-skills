import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireReception } from '@/lib/auth';

// Reception cancels an appointment from the admin screen.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireReception();
  const { id } = await params;
  const result = await db.appointment.updateMany({
    where: { id: Number(id), status: 'booked' },
    data: { status: 'cancelled' },
  });
  if (result.count === 0) return NextResponse.json({ error: 'not_cancellable' }, { status: 409 });
  return NextResponse.json({ ok: true });
}

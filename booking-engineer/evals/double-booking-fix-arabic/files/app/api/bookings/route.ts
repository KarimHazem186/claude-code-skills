import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';

const Body = z.object({
  doctorId: z.number().int(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  patientName: z.string().min(2),
  patientPhone: z.string().min(8),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: 'invalid' }, { status: 400 });
  const { doctorId, date, time, patientName, patientPhone } = parsed.data;

  const existing = await db.appointment.findFirst({
    where: { doctorId, date, time, status: { not: 'cancelled' } },
  });
  if (existing) {
    return NextResponse.json({ error: 'slot_taken' }, { status: 409 });
  }

  const appointment = await db.appointment.create({
    data: { doctorId, date, time, patientName, patientPhone },
  });

  return NextResponse.json({ id: appointment.id, date, time }, { status: 201 });
}

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { scheduleReminder } from '@/lib/reminders';

const Body = z.object({
  stylistId: z.number().int(),
  serviceId: z.number().int(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  customerName: z.string().min(2),
  customerPhone: z.string().min(8),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: 'invalid' }, { status: 400 });
  const { stylistId, serviceId, date, time, customerName, customerPhone } = parsed.data;

  const service = await db.service.findUniqueOrThrow({ where: { id: serviceId } });
  const startsAt = new Date(`${date}T${time}:00`);
  const endsAt = new Date(startsAt.getTime() + service.durationMin * 60_000);

  try {
    const booking = await db.booking.create({
      data: { stylistId, serviceId, startsAt, endsAt, customerName, customerPhone, pricePiasters: service.pricePiasters },
    });
    scheduleReminder(booking);
    return NextResponse.json({ id: booking.id, cancelUrl: `/api/bookings/${booking.id}/cancel` }, { status: 201 });
  } catch (e: any) {
    if (e?.code === 'P2002') return NextResponse.json({ error: 'slot_taken' }, { status: 409 });
    throw e;
  }
}

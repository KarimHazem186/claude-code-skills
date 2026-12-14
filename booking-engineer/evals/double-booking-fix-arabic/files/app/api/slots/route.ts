import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

// Free times for one doctor on one day (the clinic works 17:00 to 22:00).
export async function GET(req: Request) {
  const url = new URL(req.url);
  const doctorId = Number(url.searchParams.get('doctorId'));
  const date = url.searchParams.get('date') ?? '';

  const doctor = await db.doctor.findUnique({ where: { id: doctorId } });
  if (!doctor) return NextResponse.json({ error: 'not_found' }, { status: 404 });

  const taken = await db.appointment.findMany({
    where: { doctorId, date, status: { not: 'cancelled' } },
    select: { time: true },
  });
  const takenSet = new Set(taken.map((a) => a.time));

  const times: string[] = [];
  for (let m = 17 * 60; m + doctor.slotMinutes <= 22 * 60; m += doctor.slotMinutes) {
    const t = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    if (!takenSet.has(t)) times.push(t);
  }
  return NextResponse.json({ times });
}

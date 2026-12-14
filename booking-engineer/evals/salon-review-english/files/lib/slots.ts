import { db } from './db';

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// Free start times for one stylist, one service, one day ("2026-12-20").
export async function getSlots(stylistId: number, serviceId: number, date: string) {
  const service = await db.service.findUniqueOrThrow({ where: { id: serviceId } });
  const weekday = new Date(`${date}T12:00:00`).getDay();
  const hours = await db.workingHours.findUnique({ where: { stylistId_weekday: { stylistId, weekday } } });
  if (!hours) return [];

  const dayStart = new Date(`${date}T00:00:00`);
  const dayEnd = new Date(`${date}T23:59:59`);
  const bookings = await db.booking.findMany({
    where: { stylistId, startsAt: { gte: dayStart, lte: dayEnd } },
    select: { startsAt: true, endsAt: true },
  });

  const slots: { time: string; startsAt: Date }[] = [];
  for (let m = toMin(hours.opens); m + service.durationMin <= toMin(hours.closes); m += 30) {
    const time = toHHMM(m);
    const startsAt = new Date(`${date}T${time}:00`);
    const endsAt = new Date(startsAt.getTime() + service.durationMin * 60_000);
    const clash = bookings.some((b) => b.startsAt < endsAt && startsAt < b.endsAt);
    if (!clash) slots.push({ time, startsAt });
  }
  return slots;
}

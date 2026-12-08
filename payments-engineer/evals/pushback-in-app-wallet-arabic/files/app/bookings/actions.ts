'use server';
import { db } from '@/lib/db';
import { getUser } from '@/lib/auth';

export async function requestBooking(teacherId: string, startsAt: string) {
  const user = await getUser();
  const teacher = await db.user.findUniqueOrThrow({ where: { id: teacherId } });
  return db.booking.create({
    data: { studentId: user.id, teacherId: teacher.id, startsAt: new Date(startsAt), priceCents: 25000 },
  });
}

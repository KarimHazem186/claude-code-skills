import { getTranslations } from 'next-intl/server';
import { prisma } from '@/lib/db';
import { requireRole } from '@/lib/auth';
import Link from 'next/link';

export default async function AppointmentsPage({ searchParams }: { searchParams: Promise<{ date?: string; doctorId?: string }> }) {
  await requireRole(['ADMIN', 'RECEPTION']);
  const t = await getTranslations('appointments');
  const { date, doctorId } = await searchParams;
  const day = date ?? new Date().toISOString().slice(0, 10);
  const rows = await prisma.appointment.findMany({
    where: { day, ...(doctorId ? { doctorId } : {}) },
    include: { patient: { select: { name: true } }, doctor: { select: { name: true } } },
    orderBy: { startsAt: 'asc' },
  });
  return (
    <main>
      <Link href="appointments/new">{t('new')}</Link>
      <table>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id}>
              <td>{a.startsAt.toISOString()}</td>
              <td>{a.patient.name}</td>
              <td>{a.doctor.name}</td>
              <td>{t(`status.${a.status}`)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}

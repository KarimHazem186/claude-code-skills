import { db } from '@/lib/db';

export default async function AdminBookings() {
  const bookings = await db.booking.findMany({
    orderBy: { startsAt: 'asc' },
    take: 50,
    include: { stylist: true, service: true },
  });
  return (
    <table dir="rtl">
      <tbody>
        {bookings.map((b) => (
          <tr key={b.id}>
            <td>{b.stylist.name}</td>
            <td>{b.service.name}</td>
            <td>{b.startsAt.toLocaleString('ar-EG', { timeZone: 'Africa/Cairo' })}</td>
            <td>{b.status}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

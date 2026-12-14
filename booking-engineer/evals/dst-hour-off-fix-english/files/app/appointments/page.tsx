import { pool } from '@/lib/db';
import { formatCairo } from '@/lib/time';

export default async function AppointmentsPage() {
  const { rows } = await pool.query(
    `select a.id, d.name as doctor, a.starts_at, a.status
       from appointments a join doctors d on d.id = a.doctor_id
      where a.starts_at >= now()::timestamp - interval '1 day'
      order by a.starts_at limit 100`,
  );
  return (
    <ul>
      {rows.map((r) => (
        <li key={r.id}>
          {formatCairo(r.starts_at)} with {r.doctor} ({r.status})
        </li>
      ))}
    </ul>
  );
}

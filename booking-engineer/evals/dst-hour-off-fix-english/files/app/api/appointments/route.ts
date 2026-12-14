import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';

export async function POST(req: Request) {
  const { doctorId, date, time, durationMin, patientName, patientPhone } = await req.json();
  const startsAt = `${date} ${time}:00`;
  const { rows } = await pool.query(
    `insert into appointments (doctor_id, patient_name, patient_phone, starts_at, ends_at)
     values ($1, $2, $3, $4::timestamp, $4::timestamp + make_interval(mins => $5))
     returning id`,
    [doctorId, patientName, patientPhone, startsAt, durationMin ?? 20],
  );
  return NextResponse.json({ id: rows[0].id }, { status: 201 });
}

export async function GET(req: Request) {
  const date = new URL(req.url).searchParams.get('date');
  const { rows } = await pool.query(
    `select id, doctor_id, starts_at, ends_at, status from appointments
      where starts_at::date = $1 order by starts_at`,
    [date],
  );
  return NextResponse.json({ appointments: rows });
}

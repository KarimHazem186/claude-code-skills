'use client';
import { useState } from 'react';

export function BookingForm({ doctorId, date, time }: { doctorId: number; date: string; time: string }) {
  const [message, setMessage] = useState('');

  async function submit(form: FormData) {
    const res = await fetch('/api/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        doctorId,
        date,
        time,
        patientName: form.get('name'),
        patientPhone: form.get('phone'),
      }),
    });
    const json = await res.json();
    if (res.status === 409 && json.error === 'slot_taken') {
      setMessage('الميعاد ده اتحجز، اختار ميعاد تاني');
      return;
    }
    if (!res.ok) {
      setMessage('حصلت مشكلة، حاول تاني');
      return;
    }
    setMessage(`تم الحجز، رقم الحجز ${json.id}`);
  }

  return (
    <form action={submit} dir="rtl">
      <input name="name" placeholder="الاسم" required />
      <input name="phone" placeholder="رقم الموبايل" required />
      <button type="submit">احجز {time}</button>
      {message && <p>{message}</p>}
    </form>
  );
}

'use client';
import { useState } from 'react';

export default function Checkout() {
  const [form, setForm] = useState({ full_name: '', phone: '', email: '', governorate: '', city: '', street: '', building: '', notes: '' });
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/checkout', { method: 'POST', body: JSON.stringify(form) });
    const { iframeUrl } = await res.json();
    window.location.href = iframeUrl; // Paymob hosted payment page
  }

  return (
    <form onSubmit={submit}>
      <input placeholder="الاسم" value={form.full_name} onChange={set('full_name')} required />
      <input placeholder="رقم الموبايل" value={form.phone} onChange={set('phone')} required />
      <input placeholder="الإيميل" type="email" value={form.email} onChange={set('email')} required />
      <input placeholder="المحافظة" value={form.governorate} onChange={set('governorate')} required />
      <input placeholder="المدينة" value={form.city} onChange={set('city')} required />
      <input placeholder="الشارع" value={form.street} onChange={set('street')} required />
      <input placeholder="رقم العمارة" value={form.building} onChange={set('building')} />
      <input placeholder="ملاحظات للمندوب" value={form.notes} onChange={set('notes')} />
      <p>مصاريف الشحن 60 جنيه داخل القاهرة والجيزة</p>
      <button type="submit">ادفع</button>
    </form>
  );
}

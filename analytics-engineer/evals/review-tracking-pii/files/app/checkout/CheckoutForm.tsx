'use client';
import posthog from 'posthog-js';
import { useState } from 'react';
import { supabase } from '@/lib/supabase';

export function CheckoutForm({ cartId, total }: { cartId: string; total: number }) {
  const [form, setForm] = useState({ fullName: '', phone: '', address: '', city: '' });

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    posthog.capture('Order Placed', {
      total,
      full_name: form.fullName,
      phone: form.phone,
      address: `${form.address}, ${form.city}`,
      email: (await supabase.auth.getUser()).data.user?.email,
    });
    const { data, error } = await supabase.functions.invoke('create-order', { body: { cartId, shipping: form } });
    if (!error) window.location.href = data.paymentUrl;
  }

  return (
    <form onSubmit={onSubmit}>
      <input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="الاسم بالكامل" />
      <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="رقم الموبايل" />
      <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="العنوان" />
      <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="المدينة" />
      <button>اطلب</button>
    </form>
  );
}

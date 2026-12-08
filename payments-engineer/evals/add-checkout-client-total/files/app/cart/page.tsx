'use client';
import { useState } from 'react';
import { useCart } from '@/lib/cart';

export default function CartPage() {
  const { items, clear } = useCart(); // [{ id, name, price, qty }]
  const [form, setForm] = useState({ name: '', phone: '', address: '' });
  const total = items.reduce((s, i) => s + i.price * i.qty, 0);

  async function placeOrder() {
    const res = await fetch('/api/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, items, total }),
    });
    if (res.ok) { clear(); window.location.href = '/thanks'; }
  }

  return (
    <main dir="rtl" className="p-6 space-y-4">
      {items.map((i) => <div key={i.id}>{i.name} × {i.qty} = {i.price * i.qty} ج.م</div>)}
      <p className="font-bold">الإجمالي: {total} ج.م</p>
      <input placeholder="الاسم" onChange={(e) => setForm({ ...form, name: e.target.value })} />
      <input placeholder="الموبايل" onChange={(e) => setForm({ ...form, phone: e.target.value })} />
      <input placeholder="العنوان" onChange={(e) => setForm({ ...form, address: e.target.value })} />
      <button onClick={placeOrder}>تأكيد الطلب</button>
    </main>
  );
}

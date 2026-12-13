'use client';
import { useState } from 'react';

type Item = { product_id: string; qty: number };

export function CheckoutForm({ items, subtotal }: { items: Item[]; subtotal: number }) {
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items, address, phone }),
    });
    const data = await res.json();
    setMsg(res.ok ? 'تم تسجيل الأوردر' : data.error === 'OUT_OF_STOCK' ? 'فيه منتج خلص من المخزون' : 'حصلت مشكلة');
  }

  return (
    <form onSubmit={submit} dir="rtl">
      <p>الإجمالي قبل الشحن: {(subtotal / 100).toLocaleString('ar-EG')} ج.م</p>
      <p>الشحن: ٥٠ ج.م</p>
      <label>العنوان<textarea value={address} onChange={(e) => setAddress(e.target.value)} required /></label>
      <label>الموبايل<input value={phone} onChange={(e) => setPhone(e.target.value)} required /></label>
      <button type="submit">تأكيد الطلب</button>
      {msg && <p role="status">{msg}</p>}
    </form>
  );
}

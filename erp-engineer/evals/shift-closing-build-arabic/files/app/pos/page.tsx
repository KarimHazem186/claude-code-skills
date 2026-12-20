'use client';
import { useState } from 'react';

export default function Pos() {
  const [cart, setCart] = useState<{ productId: number; qty: number }[]>([]);
  const [msg, setMsg] = useState('');
  async function pay(method: 'cash' | 'card' | 'wallet') {
    const r = await fetch('/api/orders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lines: cart, method }) });
    setMsg(r.ok ? 'تم البيع' : await r.text());
    if (r.ok) setCart([]);
  }
  return (
    <main dir="rtl">
      <h1>نقطة البيع</h1>
      <button onClick={() => setCart([...cart, { productId: 1, qty: 1 }])}>إضافة منتج</button>
      <button onClick={() => pay('cash')}>كاش</button>
      <button onClick={() => pay('card')}>فيزا</button>
      <p>{msg}</p>
    </main>
  );
}

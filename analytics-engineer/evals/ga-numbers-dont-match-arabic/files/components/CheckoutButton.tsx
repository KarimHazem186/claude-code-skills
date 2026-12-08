'use client';
import { useState } from 'react';

declare global { interface Window { gtag: (...args: any[]) => void } }

export function CheckoutButton({ cart }: { cart: { productId: string; quantity: number; priceCents: number }[] }) {
  const [loading, setLoading] = useState(false);
  const total = cart.reduce((s, i) => s + i.priceCents * i.quantity, 0) / 100;

  async function pay() {
    setLoading(true);
    window.gtag('event', 'purchase', { value: total, currency: 'EGP', items: cart.map((i) => ({ item_id: i.productId, quantity: i.quantity })) });
    const res = await fetch('/api/checkout', { method: 'POST', body: JSON.stringify({ items: cart.map(({ productId, quantity }) => ({ productId, quantity })) }) });
    const { url } = await res.json();
    window.location.href = url;
  }

  return <button onClick={pay} disabled={loading}>ادفع {total} جنيه</button>;
}

'use client';
import { useState } from 'react';

export function CheckoutButton({ cart, email, customerName }: { cart: { bookId: string; qty: number }[]; email: string; customerName: string }) {
  const [loading, setLoading] = useState(false);
  async function go() {
    setLoading(true);
    // retry up to 3 times because checkout sometimes fails
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await fetch('/api/checkout', { method: 'POST', body: JSON.stringify({ email, customerName, items: cart }) });
      if (res.ok) { const { checkoutUrl } = await res.json(); location.href = checkoutUrl; return; }
    }
    setLoading(false);
    alert('حصلت مشكلة، حاول تاني');
  }
  return <button onClick={go} disabled={loading}>{loading ? '...' : 'ادفع'}</button>;
}

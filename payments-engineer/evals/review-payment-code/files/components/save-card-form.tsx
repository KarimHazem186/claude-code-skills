'use client';
import { useState } from 'react';

export function SaveCardForm() {
  const [card, setCard] = useState({ holderName: '', cardNumber: '', expiry: '', cvv: '' });
  async function save() {
    await fetch('/api/cards', { method: 'POST', body: JSON.stringify(card) });
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-2">
      <input name="holderName" onChange={(e) => setCard({ ...card, holderName: e.target.value })} />
      <input name="cardNumber" inputMode="numeric" onChange={(e) => setCard({ ...card, cardNumber: e.target.value })} />
      <input name="expiry" placeholder="MM/YY" onChange={(e) => setCard({ ...card, expiry: e.target.value })} />
      <input name="cvv" onChange={(e) => setCard({ ...card, cvv: e.target.value })} />
      <button>احفظ الكارت</button>
    </form>
  );
}

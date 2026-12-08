'use client';
import { checkoutUrl } from '@/lib/paymob';

export function PayButton({ booking }: { booking: { id: string; price: number } }) {
  async function pay() {
    const res = await fetch('https://accept.paymob.com/v1/intention/', {
      method: 'POST',
      headers: { Authorization: `Token ${process.env.NEXT_PUBLIC_PAYMOB_SECRET_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount_cents: Math.round(booking.price * 100),
        amount: Math.round(booking.price * 100),
        currency: 'EGP',
        payment_methods: [Number(process.env.NEXT_PUBLIC_PAYMOB_CARD_INTEGRATION_ID)],
        special_reference: booking.id,
      }),
    });
    const data = await res.json();
    window.location.href = checkoutUrl(data.client_secret);
  }
  return <button onClick={pay} className="btn-primary">ادفع الآن</button>;
}

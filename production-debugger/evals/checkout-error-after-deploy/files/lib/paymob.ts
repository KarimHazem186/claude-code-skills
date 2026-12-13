import crypto from 'node:crypto';

const HMAC_SECRET = process.env.PAYMOB_HMAC_SECRET;

export function signCheckout(payload: { orderId: string; amountPiasters: number }) {
  const data = `${payload.orderId}:${payload.amountPiasters}`;
  return crypto.createHmac('sha512', HMAC_SECRET as string).update(data).digest('hex');
}

export async function createPaymentKey(orderId: string, amountPiasters: number) {
  const signature = signCheckout({ orderId, amountPiasters });
  const res = await fetch('https://accept.paymob.com/api/acceptance/payment_keys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ auth_token: process.env.PAYMOB_API_KEY, amount_cents: amountPiasters, order_id: orderId, integration_id: Number(process.env.PAYMOB_INTEGRATION_ID), signature }),
  });
  if (!res.ok) throw new Error(`paymob ${res.status}`);
  return (await res.json()).token as string;
}

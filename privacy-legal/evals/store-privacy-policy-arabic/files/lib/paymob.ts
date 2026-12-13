// Server-only: creates a Paymob payment key; the customer pays on Paymob's hosted iframe.
export async function createPaymentKey(order: { id: number; total: number }, billing: { first_name: string; last_name: string; phone_number: string; email: string; city: string; street: string }) {
  const auth = await fetch('https://accept.paymob.com/api/auth/tokens', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: process.env.PAYMOB_API_KEY }),
  }).then((r) => r.json());

  const res = await fetch('https://accept.paymob.com/api/acceptance/payment_keys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      auth_token: auth.token,
      amount_cents: order.total,
      currency: 'EGP',
      integration_id: Number(process.env.PAYMOB_INTEGRATION_ID),
      billing_data: { ...billing, country: 'EG', apartment: 'NA', floor: 'NA', building: 'NA', state: 'NA' },
    }),
  }).then((r) => r.json());
  return res.token as string;
}

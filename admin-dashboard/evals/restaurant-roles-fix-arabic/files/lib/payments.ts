// Calls the payment provider's refund API (Paymob). Details live with the payments flow.
export async function refundPayment(paymentRef: string, amountCents: number): Promise<void> {
  const res = await fetch(`${process.env.PAYMOB_API_URL}/refunds`, {
    method: 'POST',
    headers: { Authorization: `Token ${process.env.PAYMOB_SECRET_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ transaction_id: paymentRef, amount_cents: amountCents }),
  });
  if (!res.ok) throw new Error('refund failed');
}

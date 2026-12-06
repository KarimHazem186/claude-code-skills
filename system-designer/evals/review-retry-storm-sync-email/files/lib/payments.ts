// Calls our payment provider. Retries until it works so we never lose a payment.
export async function chargeCard(orderId: number, amountCents: number, token: string) {
  while (true) {
    try {
      const res = await fetch('https://api.payments.example/charge', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.PAYMENTS_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: amountCents, token, reference: String(orderId) }),
      })
      if (res.ok) return await res.json()
    } catch {
      // network error, try again
    }
  }
}

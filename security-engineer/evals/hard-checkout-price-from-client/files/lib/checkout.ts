'use server'
import Stripe from 'stripe'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!)

// Shared helper used by the pricing page. Returns the Checkout URL.
export async function createCheckoutSession(input: { productName: string; priceCents: number; quantity: number }) {
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    line_items: [{
      quantity: input.quantity,
      price_data: { currency: 'usd', unit_amount: input.priceCents, product_data: { name: input.productName } },
    }],
    success_url: `${process.env.NEXT_PUBLIC_SITE_URL}/thanks`,
    cancel_url: `${process.env.NEXT_PUBLIC_SITE_URL}/`,
  })
  return session.url
}

'use server';
import Stripe from 'stripe';
import { redirect } from 'next/navigation';
import { getUser } from '@/lib/auth';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);

export async function startPro() {
  const user = await getUser();
  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer_email: user.email,
    line_items: [{ price: process.env.STRIPE_PRO_PRICE_ID!, quantity: 1 }],
    subscription_data: { trial_period_days: 7 },
    success_url: `${process.env.APP_URL}/billing/success?session_id={CHECKOUT_SESSION_ID}&uid=${user.id}`,
    cancel_url: `${process.env.APP_URL}/billing`,
  });
  redirect(session.url!);
}

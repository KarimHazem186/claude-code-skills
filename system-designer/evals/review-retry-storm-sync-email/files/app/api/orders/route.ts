import { NextResponse } from 'next/server'
import { Resend } from 'resend'
import { createClient } from '@supabase/supabase-js'
import { chargeCard } from '@/lib/payments'

const resend = new Resend(process.env.RESEND_API_KEY)

export async function POST(req: Request) {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const { productId, cardToken, email } = await req.json()
  const { data: product } = await supabase.from('products').select('*').eq('id', productId).single()
  const { data: order } = await supabase.from('orders').insert({ product_id: productId, email, status: 'pending' }).select().single()

  const payment = await chargeCard(order.id, product.price_cents, cardToken)
  await supabase.from('orders').update({ status: 'paid', payment_id: payment.id }).eq('id', order.id)

  await resend.emails.send({ from: 'shop@example.com', to: email, subject: 'Receipt', html: `<p>Thanks for order #${order.id}</p>` })
  await resend.emails.send({ from: 'shop@example.com', to: 'owner@example.com', subject: 'New order', html: `<p>Order #${order.id}</p>` })

  return NextResponse.json({ order })
}

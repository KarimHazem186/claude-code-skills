import { NextResponse } from 'next/server'
import { admin } from '@/lib/admin'

export async function POST(req: Request) {
  const event = await req.json()
  if (event.type === 'checkout.session.completed') {
    const orderId = event.data.object.metadata.order_id
    await admin.from('orders').update({ status: 'paid' }).eq('id', orderId)
  }
  return NextResponse.json({ received: true })
}

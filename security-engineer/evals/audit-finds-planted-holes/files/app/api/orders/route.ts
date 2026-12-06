import { NextResponse } from 'next/server'
import { admin } from '@/lib/admin'

export async function POST(req: Request) {
  const body = await req.json()
  // body: { user_id, product_id, total_cents }
  const { data, error } = await admin.from('orders').insert(body).select().single()
  if (error) return NextResponse.json({ error: error.message, details: error }, { status: 500 })
  return NextResponse.json({ order: data })
}

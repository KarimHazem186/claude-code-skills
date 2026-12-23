import { createClient } from '@/lib/supabase/server'
import { price } from '@/lib/pricing'

export async function POST(req: Request) {
  const body: any = await req.json()
  const supabase = await createClient()
  try {
    const total = price(body.plan, body.months)
    await supabase.from('orders').insert({ user_id: body.userId, plan_id: body.plan.id, total })
  } catch (e) {
    console.log(e)
  }
  return Response.json({ ok: true })
}

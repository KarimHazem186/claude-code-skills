import { createClient } from '@supabase/supabase-js'

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const PAGE_SIZE = 50

export default async function AdminOrders({ searchParams }: { searchParams: Promise<{ page?: string; q?: string }> }) {
  const { page = '1', q = '' } = await searchParams
  const p = Math.max(1, Number(page))

  let query = supabase
    .from('orders')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range((p - 1) * PAGE_SIZE, p * PAGE_SIZE - 1)
  if (q) query = query.ilike('customer_email', `%${q}%`)

  const { data: orders, count } = await query
  const pages = Math.ceil((count ?? 0) / PAGE_SIZE)

  return (
    <main>
      <form><input name="q" defaultValue={q} placeholder="Search customer email" /></form>
      <p>{count} orders</p>
      <table>
        <tbody>
          {orders?.map((o) => (
            <tr key={o.id}><td>{o.id}</td><td>{o.customer_email}</td><td>{o.status}</td><td>{o.total_cents / 100}</td><td>{o.created_at}</td></tr>
          ))}
        </tbody>
      </table>
      <nav>{Array.from({ length: Math.min(pages, 10) }, (_, i) => <a key={i} href={`?page=${i + 1}&q=${q}`}>{i + 1}</a>)}</nav>
    </main>
  )
}

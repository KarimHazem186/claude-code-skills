import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: product } = await supabase.from('products').select('id, name, price_cents').eq('id', id).single()
  if (!product) notFound()
  return (
    <main>
      <h1>{product.name}</h1>
      <p>${(product.price_cents / 100).toFixed(2)}</p>
    </main>
  )
}

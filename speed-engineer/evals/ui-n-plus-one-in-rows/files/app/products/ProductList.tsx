'use client'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

function ProductRow({ product }: { product: { id: number; name: string; price_cents: number } }) {
  const { data: rating } = useQuery({
    queryKey: ['rating', product.id],
    queryFn: async () => {
      const { data } = await supabase.from('reviews').select('rating').eq('product_id', product.id)
      if (!data?.length) return null
      return data.reduce((s, r) => s + r.rating, 0) / data.length
    },
  })
  return (
    <tr>
      <td>{product.name}</td>
      <td>${(product.price_cents / 100).toFixed(2)}</td>
      <td>{rating ? rating.toFixed(1) : '—'}</td>
    </tr>
  )
}

export default function ProductList() {
  const { data: products, isLoading } = useQuery({
    queryKey: ['products'],
    queryFn: async () => (await supabase.from('products').select('*').order('name')).data ?? [],
  })
  if (isLoading) return <p>Loading...</p>
  return (
    <table>
      <tbody>{products?.map((p) => <ProductRow key={p.id} product={p} />)}</tbody>
    </table>
  )
}

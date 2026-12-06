import { createClient } from '@supabase/supabase-js'

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)

export default async function FeedPage() {
  const { data: posts } = await supabase
    .from('posts')
    .select('id, title, image_url, created_at, author:profiles(name)')
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(20)

  return (
    <main>
      {posts?.map((p) => (
        <article key={p.id}>
          <h2>{p.title}</h2>
          {p.image_url && <img src={p.image_url} alt={p.title} />}
        </article>
      ))}
    </main>
  )
}

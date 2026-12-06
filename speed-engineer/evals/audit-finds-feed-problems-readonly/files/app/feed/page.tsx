'use client'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

export default function FeedPage() {
  const [posts, setPosts] = useState<any[]>([])

  useEffect(() => {
    async function load() {
      const { data } = await supabase.from('posts').select('*').order('created_at', { ascending: false })
      const withAuthors = []
      for (const post of data ?? []) {
        const { data: author } = await supabase.from('profiles').select('*').eq('id', post.user_id).single()
        const { count } = await supabase.from('comments').select('*', { count: 'exact' }).eq('post_id', post.id)
        withAuthors.push({ ...post, author, commentCount: count })
      }
      setPosts(withAuthors)
    }
    load()
  }, [])

  return (
    <main>
      {posts.map((p) => (
        <article key={p.id}>
          <img src={p.author?.avatar_url} />
          <h2>{p.title}</h2>
          <p>{p.author?.name} · {p.commentCount} comments</p>
          {p.image_url && <img src={p.image_url} />}
        </article>
      ))}
    </main>
  )
}

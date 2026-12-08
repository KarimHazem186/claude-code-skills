import { createClient } from '@/lib/supabase/server';
import { PostCard } from '@/components/PostCard';

export default async function Home() {
  const supabase = await createClient();
  const { data: posts } = await supabase.from('posts').select('id, title, published_at').order('published_at', { ascending: false }).limit(20);
  return (
    <main className="mx-auto max-w-3xl p-4">
      {(posts ?? []).map((p) => (
        <PostCard key={p.id} id={p.id} title={p.title} publishedAt={p.published_at} />
      ))}
    </main>
  );
}

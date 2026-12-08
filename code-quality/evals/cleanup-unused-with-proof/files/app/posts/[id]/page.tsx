import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { formatDate } from '@/lib/format';

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: post } = await supabase.from('posts').select('title, body, published_at').eq('id', id).single();
  if (!post) notFound();
  return (
    <article className="prose mx-auto p-4">
      <h1>{post.title}</h1>
      <p>{formatDate(post.published_at)}</p>
      <div>{post.body}</div>
    </article>
  );
}

import { notFound } from 'next/navigation';
import { getPost, type Locale } from '@/lib/posts';

export const metadata = { title: 'Blog | Nour Tech' };

export default async function PostPage({ params }: { params: Promise<{ locale: Locale; slug: string }> }) {
  const { locale, slug } = await params;
  const post = getPost(slug, locale);
  if (!post) notFound();
  return (
    <article>
      <h1>{post.title}</h1>
      <p>{post.author} · {post.publishedAt}</p>
      <img src={post.cover} alt={post.title} />
      <div>{post.body}</div>
    </article>
  );
}

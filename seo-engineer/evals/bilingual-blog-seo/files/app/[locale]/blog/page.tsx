import Link from 'next/link';
import { getPosts, type Locale } from '@/lib/posts';

export default async function BlogIndex({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  const posts = getPosts(locale);
  return (
    <main>
      <h1>{locale === 'ar' ? 'المقالات' : 'Articles'}</h1>
      <ul>
        {posts.map((p) => (
          <li key={p.slug}><Link href={`/${locale}/blog/${p.slug}`}>{p.title}</Link></li>
        ))}
      </ul>
    </main>
  );
}

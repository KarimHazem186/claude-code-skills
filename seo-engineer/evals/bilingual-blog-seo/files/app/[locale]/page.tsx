import Link from 'next/link';
import ar from '@/messages/ar.json';
import en from '@/messages/en.json';

export default async function Home({ params }: { params: Promise<{ locale: 'ar' | 'en' }> }) {
  const { locale } = await params;
  const t = locale === 'ar' ? ar : en;
  return (
    <main>
      <h1>{t.home.title}</h1>
      <p>{t.home.intro}</p>
      <Link href={`/${locale}/blog`}>{t.blog.title}</Link>
    </main>
  );
}

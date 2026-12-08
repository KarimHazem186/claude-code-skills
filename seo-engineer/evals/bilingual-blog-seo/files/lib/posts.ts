export type Locale = 'ar' | 'en';
export const LOCALES: Locale[] = ['ar', 'en'];

type Post = {
  slug: string;                       // same slug in both languages
  publishedAt: string;
  updatedAt: string;
  author: string;
  cover: string;
  translations: Partial<Record<Locale, { title: string; summary: string; body: string }>>;
};

const posts: Post[] = [
  {
    slug: 'nextjs-server-components',
    publishedAt: '2026-09-02', updatedAt: '2026-10-10', author: 'Nour Hassan', cover: '/covers/rsc.png',
    translations: {
      ar: { title: 'شرح Server Components في Next.js', summary: 'إمتى تستخدم Server Components وإمتى Client Components، بأمثلة.', body: '...' },
      en: { title: 'Next.js Server Components explained', summary: 'When to use Server vs Client Components, with examples.', body: '...' },
    },
  },
  {
    slug: 'supabase-rls-basics',
    publishedAt: '2026-10-15', updatedAt: '2026-10-15', author: 'Nour Hassan', cover: '/covers/rls.png',
    translations: {
      ar: { title: 'أساسيات RLS في Supabase', summary: 'إزاي تحمي بيانات كل مستخدم بـ Row Level Security.', body: '...' },
      // English translation not written yet
    },
  },
];

export function getPosts(locale: Locale) {
  return posts.filter((p) => p.translations[locale]).map((p) => ({ ...p, ...p.translations[locale]! }));
}

export function getPost(slug: string, locale: Locale) {
  const p = posts.find((x) => x.slug === slug);
  const t = p?.translations[locale];
  return p && t ? { ...p, ...t, availableLocales: LOCALES.filter((l) => p.translations[l]) } : null;
}

export function getAllPosts() {
  return posts;
}

import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Nour Tech Blog',
  description: 'Programming tutorials',
};

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return (
    <html lang={locale}>
      <body>{children}</body>
    </html>
  );
}

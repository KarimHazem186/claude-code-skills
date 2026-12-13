import Header from '@/components/Header';

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: 'ar' | 'en' }> }) {
  const { locale } = await params;
  return (
    <html lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <body>
        <Header locale={locale} />
        {children}
      </body>
    </html>
  );
}

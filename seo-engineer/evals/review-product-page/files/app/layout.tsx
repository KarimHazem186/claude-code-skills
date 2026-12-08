import type { Metadata } from 'next';

export const metadata: Metadata = {
  metadataBase: new URL('https://nilehome.com'),
  title: { default: 'Nile Home — Egyptian cotton bedding', template: '%s | Nile Home' },
  description: 'Egyptian cotton sheets, towels and bedding, delivered across Egypt.',
  robots: process.env.VERCEL_ENV === 'production' ? undefined : { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

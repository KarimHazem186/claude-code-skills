import { Providers } from './providers';
import { AuthSync } from '@/components/AuthSync';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>
        <Providers>
          <AuthSync />
          {children}
        </Providers>
      </body>
    </html>
  );
}

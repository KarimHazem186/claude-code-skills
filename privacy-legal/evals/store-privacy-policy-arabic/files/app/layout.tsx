import { MetaPixel } from '../components/MetaPixel';
import { PostHogProvider } from '../components/PostHogProvider';

export const metadata = { title: 'وردة | هدايا وورد' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>
        <PostHogProvider>{children}</PostHogProvider>
        <MetaPixel />
      </body>
    </html>
  );
}

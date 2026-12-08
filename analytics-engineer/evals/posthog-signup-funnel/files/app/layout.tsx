import { getSessionUser } from '@/lib/auth';
import { UserMenu } from '@/components/UserMenu';

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  return (
    <html lang="ar" dir="rtl">
      <body>
        <header>{user ? <UserMenu user={{ id: user.id, name: user.name }} /> : <a href="/signup">Sign up</a>}</header>
        {children}
      </body>
    </html>
  );
}

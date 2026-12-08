import { getSessionUser } from '@/lib/auth';

export default async function AccountPage() {
  const user = await getSessionUser();
  if (!user) return null;
  return (
    <section>
      <h1>حسابي</h1>
      <p>{user.name}</p>
      <p>{user.phone}</p>
      <p>{user.school} — {user.governorate}</p>
    </section>
  );
}

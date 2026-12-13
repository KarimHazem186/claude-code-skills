'use client';
import { createBrowserClient } from '@supabase/ssr';

const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

export default function Account() {
  async function uploadAvatar(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const { data: { user } } = await supabase.auth.getUser();
    if (!file || !user) return;
    const path = `${user.id}/${Date.now()}-${file.name}`;
    await supabase.storage.from('avatars').upload(path, file);
    await supabase.from('profiles').update({ avatar_path: path }).eq('id', user.id);
  }

  return (
    <section>
      <h2>حسابي</h2>
      <label>صورتك <input type="file" accept="image/*" onChange={uploadAvatar} /></label>
      <a href="/account/addresses">عناويني</a>
      <a href="/orders">طلباتي</a>
    </section>
  );
}

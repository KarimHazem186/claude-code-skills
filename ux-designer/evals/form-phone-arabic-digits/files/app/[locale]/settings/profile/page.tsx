import { getTranslations } from 'next-intl/server';
import { createClient } from '@/lib/supabase/server';
import ProfileForm from './ProfileForm';

export default async function ProfilePage() {
  const t = await getTranslations('profile');
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = await supabase.from('profiles').select('full_name, phone').eq('id', user!.id).single();
  return (
    <main className="mx-auto max-w-lg p-4">
      <h1 className="mb-6 text-2xl font-semibold">{t('title')}</h1>
      <ProfileForm initial={profile ?? { full_name: '', phone: null }} />
    </main>
  );
}

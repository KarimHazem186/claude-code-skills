'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

type State = { ok: boolean; error?: string };

export async function updateProfile(_prev: State, formData: FormData): Promise<State> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'unauthenticated' };

  const fullName = String(formData.get('fullName') ?? '');
  const { error } = await supabase.from('profiles').update({ full_name: fullName }).eq('id', user.id);
  if (error) return { ok: false, error: 'save_failed' };
  revalidatePath('/settings/profile');
  return { ok: true };
}

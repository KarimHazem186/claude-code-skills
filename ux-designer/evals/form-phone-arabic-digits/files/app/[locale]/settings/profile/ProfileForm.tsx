'use client';
import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { updateProfile } from './actions';

export default function ProfileForm({ initial }: { initial: { full_name: string; phone: string | null } }) {
  const t = useTranslations('profile');
  const [state, action, pending] = useActionState(updateProfile, { ok: false });
  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="fullName" className="block text-sm font-medium">{t('fullName')}</label>
        <input id="fullName" name="fullName" defaultValue={initial.full_name} className="mt-1 w-full rounded-md border px-3 py-2" />
      </div>
      {state.ok && <p className="text-sm text-green-700">{t('saved')}</p>}
      {state.error && <p className="text-sm text-red-600">{t('errors.generic')}</p>}
      <button disabled={pending} className="rounded-md bg-black px-4 py-2 text-white disabled:opacity-50">{t('save')}</button>
    </form>
  );
}

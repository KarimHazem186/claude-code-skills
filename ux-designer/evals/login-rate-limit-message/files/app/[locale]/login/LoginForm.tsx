'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

export default function LoginForm() {
  const t = useTranslations('login');
  const router = useRouter();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError('');
    const form = new FormData(e.currentTarget);
    const res = await fetch('/api/login', { method: 'POST', body: JSON.stringify(Object.fromEntries(form)) });
    setLoading(false);
    if (!res.ok) {
      e.currentTarget?.reset();
      setError(t('error'));
      return;
    }
    router.push('/dashboard');
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <label className="block">{t('email')}<input name="email" type="email" className="mt-1 w-full rounded border px-3 py-2" /></label>
      <label className="block">{t('password')}<input name="password" type="password" className="mt-1 w-full rounded border px-3 py-2" /></label>
      {error && <p className="text-red-600">{error}</p>}
      <button disabled={loading} className="w-full rounded bg-black py-2 text-white">{t('submit')}</button>
    </form>
  );
}

import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Button } from '@/components/ui/button';

export default async function ProjectsPage() {
  const t = await getTranslations('projects');
  return (
    <main className="mx-auto max-w-3xl p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <Button asChild><Link href="/projects/new">{t('new')}</Link></Button>
      </div>
      <p className="mt-8 text-muted-foreground">{t('empty')}</p>
    </main>
  );
}

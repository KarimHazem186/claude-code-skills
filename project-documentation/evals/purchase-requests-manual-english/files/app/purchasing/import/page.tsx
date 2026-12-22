import { notFound } from 'next/navigation';
import { features } from '@/config/features';
import { getTranslations } from 'next-intl/server';

export default async function ImportPage() {
  if (!features.bulkImport) notFound();
  const t = await getTranslations('import');
  return (
    <form>
      <h1>{t('title')}</h1>
      <input type="file" name="csv" accept=".csv" />
      <button type="submit">{t('upload')}</button>
    </form>
  );
}

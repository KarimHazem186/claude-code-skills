import { getTranslations } from 'next-intl/server';
import { getSessionUser } from '@/lib/auth';
import { CAN } from '@/lib/roles';
import { prisma } from '@/lib/db';
import { notFound } from 'next/navigation';

export default async function RequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getSessionUser();
  const t = await getTranslations('request');
  const req = await prisma.request.findUnique({ where: { id }, include: { lines: true } });
  if (!req) notFound();
  const can = (p: string) => CAN[p].includes(user.role);
  const own = req.requesterId === user.id;
  return (
    <main>
      <h1>{req.title}</h1>
      <p>{t(`status.${req.status}`)}</p>
      {req.status === 'SUBMITTED' && can('request.authorize') && !own && (
        <form>
          <textarea name="comment" placeholder={t('comment')} />
          <button formAction="authorize">{t('authorize')}</button>
          <button formAction="return">{t('returnForChanges')}</button>
          <button formAction="reject">{t('reject')}</button>
        </form>
      )}
      {req.status === 'AUTHORIZED' && can('request.order') && <a href={`/purchasing/${id}/order`}>{t('createOrder')}</a>}
      {req.status === 'ORDERED' && can('request.receive') && <button formAction="receive">{t('markReceived')}</button>}
    </main>
  );
}

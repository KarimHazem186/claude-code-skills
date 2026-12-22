import { getTranslations } from 'next-intl/server';
import { prisma } from '@/lib/db';
import { requirePermission } from '@/lib/auth';

export default async function OrdersPage() {
  await requirePermission('orders.view');
  const t = await getTranslations('orders');
  const orders = await prisma.order.findMany({ include: { customer: true }, orderBy: { createdAt: 'desc' }, take: 50 });
  return (
    <table>
      <thead><tr><th>{t('customer')}</th><th>{t('phone')}</th><th>{t('address')}</th><th>{t('total')}</th></tr></thead>
      <tbody>
        {orders.map((o) => (
          <tr key={o.id}>
            <td>{o.customer.name}</td>
            <td>{o.customer.phone}</td>
            <td>{o.customer.address}</td>
            <td>{(o.totalPiasters / 100).toFixed(2)} ج.م</td>
            <td>{t(`status.${o.status}`)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

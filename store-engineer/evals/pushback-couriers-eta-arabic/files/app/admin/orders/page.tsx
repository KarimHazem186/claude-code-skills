import { prisma } from '@/lib/db';
import { requireStaff } from '@/lib/auth';

export default async function OrdersPage() {
  await requireStaff();
  const orders = await prisma.order.findMany({ orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, customer: true, status: true, total: true, createdAt: true } });
  return (
    <main dir="rtl">
      <h1>الأوردرات</h1>
      <table>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id}><td>{o.customer}</td><td>{o.status}</td><td>{(o.total / 100).toLocaleString('ar-EG')} ج.م</td></tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}

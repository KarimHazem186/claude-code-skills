import { db } from '@/lib/db';

export default async function SuccessPage({ searchParams }: { searchParams: Promise<{ order?: string; success?: string }> }) {
  const { order, success } = await searchParams;
  if (order && success === 'true') {
    await db.order.update({ where: { id: order }, data: { status: 'paid' } });
  }
  return (
    <main dir="rtl" className="p-8 text-center">
      <h1 className="text-2xl font-bold">{success === 'true' ? 'تم الدفع بنجاح 🎉' : 'لم تكتمل عملية الدفع'}</h1>
    </main>
  );
}

import { searchCustomers } from '@/lib/customers';
import { requireStaff } from '@/lib/auth';

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = '' } = await searchParams;
  const staff = await requireStaff();
  const customers = await searchCustomers(staff.store_id, q);

  return (
    <main dir="rtl" className="p-6">
      <h1 className="text-xl font-bold mb-4">العملاء</h1>
      <form method="get" className="mb-4 flex gap-2">
        <input name="q" defaultValue={q} placeholder="ابحث بالاسم" className="border rounded px-3 py-2 w-80" />
        <button className="bg-black text-white rounded px-4">بحث</button>
      </form>
      {customers.length === 0 ? (
        <p>مفيش عملاء بالاسم ده.</p>
      ) : (
        <table className="w-full">
          <thead><tr><th>الاسم</th><th>الموبايل</th><th>المدينة</th></tr></thead>
          <tbody>
            {customers.map((c) => (
              <tr key={c.id}><td>{c.full_name}</td><td dir="ltr">{c.phone}</td><td>{c.city}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}

'use client';
import { use, useEffect, useState } from 'react';

type Line = { date: string; type: string; ref: number; debit: number; credit: number; balance: number };
const egp = (p: number) => (p / 100).toLocaleString('ar-EG', { minimumFractionDigits: 2 });

export default function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<{ customer: { name: string; balance: number }; lines: Line[] } | null>(null);
  useEffect(() => { fetch(`/api/customers/${id}/statement`).then((r) => r.json()).then(setData); }, [id]);
  if (!data) return <p>جاري التحميل…</p>;
  return (
    <main dir="rtl">
      <h1>{data.customer.name}</h1>
      <p>الرصيد: {egp(data.customer.balance)} ج.م</p>
      <table>
        <thead><tr><th>التاريخ</th><th>النوع</th><th>مدين</th><th>دائن</th><th>الرصيد</th></tr></thead>
        <tbody>
          {data.lines.map((l) => (
            <tr key={l.type + l.ref}><td>{l.date.slice(0, 10)}</td><td>{l.type}</td><td>{egp(l.debit)}</td><td>{egp(l.credit)}</td><td>{egp(l.balance)}</td></tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}

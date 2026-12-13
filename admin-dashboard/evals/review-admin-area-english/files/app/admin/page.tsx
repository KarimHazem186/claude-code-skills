'use client';

import { useEffect, useState } from 'react';

type Row = { id: string; status: string; totalCents: number };

export default function AdminHome() {
  const [recent, setRecent] = useState<Row[]>([]);
  useEffect(() => {
    fetch('/api/admin/orders?page=0&size=10').then((r) => r.json()).then((d) => setRecent(d.rows));
  }, []);
  return (
    <main className="p-6">
      <h1 className="text-xl font-bold">Latest orders</h1>
      <ul>
        {recent.map((o) => (
          <li key={o.id}>
            {o.id} — {o.status} — {(o.totalCents / 100).toFixed(2)} EGP
          </li>
        ))}
      </ul>
    </main>
  );
}

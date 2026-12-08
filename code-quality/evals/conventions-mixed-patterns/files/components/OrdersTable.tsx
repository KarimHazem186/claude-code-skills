'use client';
import { useEffect, useState } from 'react';

export default function OrdersTable() {
  const [orders, setOrders] = useState<any[]>([]);
  useEffect(() => {
    fetch('/api/orders').then((r) => r.json()).then(setOrders);
  }, []);
  return (
    <table>
      <tbody>
        {orders.map((o) => (
          <tr key={o.id}><td>{o.id}</td><td>{o.status}</td></tr>
        ))}
      </tbody>
    </table>
  );
}

'use client';
import { useRouter } from 'next/navigation';
import { deleteOrder } from './actions';

type Order = { id: string; number: number; customer: string; total_cents: number; status: string; created_at: string };

export default function OrdersTable({ orders }: { orders: Order[] }) {
  const router = useRouter();
  return (
    <div className="mt-4 w-[900px]">
      <div className="grid grid-cols-6 gap-2 border-b py-2 text-xs font-semibold text-gray-400">
        <span>#</span><span>Customer</span><span>Total</span><span>Status</span><span>Date</span><span></span>
      </div>
      {orders.map((o) => (
        <div key={o.id} onClick={() => router.push(`/orders/${o.id}`)} className="grid cursor-pointer grid-cols-6 gap-2 border-b py-3 text-sm hover:bg-gray-100">
          <span>{o.number}</span>
          <span>{o.customer}</span>
          <span>${(o.total_cents / 100).toFixed(2)}</span>
          <span className={o.status === 'paid' ? 'text-green-500' : 'text-red-500'}>●</span>
          <span>{new Date(o.created_at).toLocaleDateString()}</span>
          <button
            onClick={(e) => { e.stopPropagation(); deleteOrder(o.id); }}
            className="text-xs text-gray-400 outline-none"
          >
            <img src="/icons/trash.svg" className="h-3 w-3" />
          </button>
        </div>
      ))}
    </div>
  );
}

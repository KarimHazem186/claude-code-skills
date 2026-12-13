'use client';
import { useState } from 'react';

export function CancelOrderButton({ orderId, onCancelled }: { orderId: string; onCancelled: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/orders/${orderId}/cancel`, { method: 'POST' });
    const data = await res.json();
    setBusy(false);
    if (data.ok) onCancelled();
    else setError(data.error === 'TOO_LATE' ? 'الأوردر اتشحن خلاص ومينفعش يتلغي' : 'حصلت مشكلة، جرّب تاني');
  }

  return (
    <div>
      <button onClick={cancel} disabled={busy}>إلغاء الأوردر</button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

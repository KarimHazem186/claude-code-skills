'use client';
import { useState } from 'react';

export function CouponBox() {
  const [code, setCode] = useState('');
  const [result, setResult] = useState<string | null>(null);
  async function check() {
    const res = await fetch('/api/coupons', { method: 'POST', body: JSON.stringify({ code }) });
    setResult(res.ok ? 'Valid coupon' : 'Invalid coupon');
  }
  return (
    <div>
      <input value={code} onChange={(e) => setCode(e.target.value)} />
      <button onClick={check}>Check</button>
      {result && <p>{result}</p>}
    </div>
  );
}

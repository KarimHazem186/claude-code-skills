'use client';
import { useCallback, useState } from 'react';

export function useCart() {
  const [count, setCount] = useState(0);
  const add = useCallback(async (productId: string) => {
    const res = await fetch('/api/cart', { method: 'POST', body: JSON.stringify({ productId }) });
    if (res.ok) setCount((c) => c + 1);
  }, []);
  return { count, add };
}

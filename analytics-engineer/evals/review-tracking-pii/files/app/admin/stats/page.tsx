'use client';
import { useEffect, useState } from 'react';

export default function StatsPage() {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    fetch('https://eu.posthog.com/api/projects/@current/insights/trend/?events=[{"id":"Order Placed"}]', {
      headers: { Authorization: `Bearer ${process.env.NEXT_PUBLIC_POSTHOG_PERSONAL_API_KEY}` },
    })
      .then((r) => r.json())
      .then((d) => setCount(d.result?.[0]?.count ?? 0));
  }, []);
  return <p>Orders this week: {count ?? '…'}</p>;
}

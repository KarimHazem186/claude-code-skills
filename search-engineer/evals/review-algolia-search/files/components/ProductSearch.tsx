'use client';
import { useState } from 'react';
import { algolia } from '@/lib/algolia';

type Hit = { objectID: string; title: string; price_cents: number; image_url: string | null };

export function ProductSearch() {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);

  return (
    <div>
      <input
        value={q}
        placeholder="Search products"
        onChange={async (e) => {
          setQ(e.target.value);
          const res = await algolia.searchSingleIndex<Hit>({ indexName: 'products', searchParams: { query: e.target.value } });
          setHits(res.hits);
        }}
      />
      <ul>{hits.map((h) => <li key={h.objectID}>{h.title} — {(h.price_cents / 100).toFixed(2)} EGP</li>)}</ul>
    </div>
  );
}

'use client';
import { useEffect, useState } from 'react';

type Product = { id: string; name: string; price: number };

export function ProductsGrid() {
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    fetch('/api/products')
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then(setProducts)
      .catch(() => setError(true));
  }, []);
  if (error) return <p>Could not load products.</p>;
  return <ul>{products.map((p) => <li key={p.id}>{p.name} — {p.price} EGP</li>)}</ul>;
}

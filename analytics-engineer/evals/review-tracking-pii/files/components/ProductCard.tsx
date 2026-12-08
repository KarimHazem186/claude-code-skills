'use client';
import posthog from 'posthog-js';

export function ProductCard({ product }: { product: { id: string; name: string; priceCents: number } }) {
  return (
    <div>
      <h3>{product.name}</h3>
      <button onClick={() => posthog.capture('product_added_to_cart', { product_id: product.id, product_name: product.name })}>أضف للسلة</button>
    </div>
  );
}

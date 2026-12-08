import { db } from '@/lib/db';

export default async function ProductsPage() {
  const products: any = await db.product.findMany();
  return (
    <ul>
      {products.map((p: any) => (
        <li key={p.id}>{p.name} — {Math.round(p.price * 1.14)} EGP</li>
      ))}
    </ul>
  );
}

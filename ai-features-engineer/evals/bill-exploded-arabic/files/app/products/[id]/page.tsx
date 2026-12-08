import { db } from '@/lib/db';
import { ProductDescription } from '@/components/product-description';
import { ShopAssistant } from '@/components/shop-assistant';

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = await db.product.findUniqueOrThrow({ where: { id } });
  return (
    <main>
      <h1>{product.name}</h1>
      <ProductDescription name={product.name} specs={product.specs} />
      <ShopAssistant />
    </main>
  );
}

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { RelatedProducts } from '@/components/related-products';

async function load(slug: string) {
  return prisma.product.findFirst({ where: { slug, published: true, deletedAt: null } });
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const p = await load(slug);
  if (!p) return {};
  return { title: `${p.name} | Towel House`, description: p.description.slice(0, 150), alternates: { canonical: `https://towelhouse.com/products/${p.slug}` } };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await load(slug);
  if (!p) notFound();
  return (
    <main>
      <h1>{p.name}</h1>
      <img src={p.imageUrl} alt={p.name} />
      <p>{p.description}</p>
      <RelatedProducts excludeId={p.id} />
    </main>
  );
}

import type { MetadataRoute } from 'next';
import { prisma } from '@/lib/db';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const products = await prisma.product.findMany({ where: { published: true, deletedAt: null }, select: { slug: true, updatedAt: true } });
  return [
    { url: 'https://towelhouse.com/' },
    ...products.map((p) => ({ url: `https://towelhouse.com/products/${p.slug}`, lastModified: p.updatedAt })),
  ];
}

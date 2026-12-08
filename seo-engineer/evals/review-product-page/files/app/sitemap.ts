import type { MetadataRoute } from 'next';
import { getPublishedSlugs } from '@/lib/products';

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const products = await getPublishedSlugs();
  return [
    { url: 'https://nilehome.com/' },
    { url: 'https://nilehome.com/products' },
    ...products.map((p) => ({ url: `https://nilehome.com/products/${p.slug}`, lastModified: p.updatedAt })),
  ];
}

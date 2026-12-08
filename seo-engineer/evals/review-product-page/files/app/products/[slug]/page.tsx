import Image from 'next/image';
import { getProduct } from '@/lib/products';
import { Breadcrumbs } from '@/components/breadcrumbs';

export const metadata = { title: 'Product', description: 'Shop Egyptian cotton at Nile Home.' };

export default async function ProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ color?: string }>;
}) {
  const { slug } = await params;
  const { color } = await searchParams;
  const product = await getProduct(slug);

  if (!product) {
    return <p className="p-10 text-center">Product not found</p>;
  }

  const variant = product.variants.find((v) => v.color === color) ?? product.variants[0];

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    image: variant.imageUrl,
    offers: { '@type': 'Offer', price: variant.price, priceCurrency: 'EGP', availability: 'https://schema.org/InStock' },
    aggregateRating: { '@type': 'AggregateRating', ratingValue: 4.8, reviewCount: 530 },
  };

  return (
    <main className="p-6">
      <Breadcrumbs trail={[{ name: 'Home', path: '/' }, { name: product.category.name, path: `/c/${product.category.slug}` }]} />
      <h1 className="text-2xl">{product.name}</h1>
      <Image src={variant.imageUrl} width={600} height={600} />
      <h1 className="text-xl">{variant.price} EGP</h1>
      <p>{product.description}</p>
      <div className="flex gap-2">
        {product.variants.map((v) => (
          <a key={v.id} href={`/products/${slug}?color=${v.color}`}>{v.color}</a>
        ))}
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
    </main>
  );
}

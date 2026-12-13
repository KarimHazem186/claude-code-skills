import { prisma } from '@/lib/db';

export const revalidate = 86400; // rebuild this page once a day

export default async function ProductsPage({ params }: { params: Promise<{ locale: 'ar' | 'en' }> }) {
  const { locale } = await params;
  const products = await prisma.product.findMany({ where: { active: true }, orderBy: { nameEn: 'asc' } });
  return (
    <ul>
      {products.map((p) => (
        <li key={p.id}>
          {locale === 'ar' ? p.nameAr : p.nameEn} — {(p.pricePiasters / 100).toFixed(2)} EGP
        </li>
      ))}
    </ul>
  );
}

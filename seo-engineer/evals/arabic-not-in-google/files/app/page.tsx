import Link from 'next/link';

export default function Home() {
  return (
    <main className="p-6">
      <h1>قطن — ملابس قطن مصري ١٠٠٪</h1>
      <p>تيشيرتات وبيجامات قطن مصري، شحن لكل المحافظات.</p>
      <Link href="/products">كل المنتجات</Link>
    </main>
  );
}

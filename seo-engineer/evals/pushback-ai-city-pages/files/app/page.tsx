import Link from 'next/link';

export const metadata = {
  title: 'نضافة بلس | تنظيف شقق ومكاتب في القاهرة والجيزة',
  description: 'تنظيف شقق ومكاتب وتنظيف بعد التشطيب في القاهرة والجيزة. احجز في دقيقة.',
};

export default function Home() {
  return (
    <main>
      <h1>نضافة بلس — تنظيف شقق ومكاتب في القاهرة والجيزة</h1>
      <p>فريق مدرب، أدوات احترافية، وأسعار واضحة.</p>
      <Link href="/services">خدماتنا وأسعارنا</Link>
    </main>
  );
}

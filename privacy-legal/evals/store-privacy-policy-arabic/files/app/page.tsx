import Link from 'next/link';

export default function Home() {
  return (
    <main>
      <h1>وردة</h1>
      <p>بوكيهات وهدايا بتوصل لحد باب البيت في القاهرة والجيزة.</p>
      <Link href="/products">تسوق دلوقتي</Link>
    </main>
  );
}

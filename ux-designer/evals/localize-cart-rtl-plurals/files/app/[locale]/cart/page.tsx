import Link from 'next/link';
import { ChevronRight, Trash2 } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { getCart } from '@/lib/cart';

export default async function CartPage() {
  const t = await getTranslations('cart');
  const items = await getCart();
  const total = items.reduce((s, i) => s + i.price_cents * i.qty, 0);

  if (items.length === 0) {
    return <main className="p-6 text-left"><p>Your cart is empty.</p></main>;
  }

  return (
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="text-2xl font-semibold text-left">{t('title')}</h1>
      <p className="text-sm text-gray-500">{items.length} {items.length === 1 ? 'item' : 'items'}</p>
      <ul className="mt-4 divide-y">
        {items.map((i) => (
          <li key={i.id} className="flex items-center py-3">
            <img src={i.image_url} alt={i.name} className="h-16 w-16 rounded-l-md object-cover" />
            <div className="ml-4 flex-1">
              <p className="font-medium">{i.name}</p>
              <p className="text-sm">Qty: {i.qty}</p>
            </div>
            <span className="mr-4">EGP {(i.price_cents / 100).toFixed(2)}</span>
            <button aria-label="Remove" className="pl-2"><Trash2 className="h-4 w-4" /></button>
          </li>
        ))}
      </ul>
      <div className="mt-6 flex items-center justify-between border-l-4 pl-4">
        <span className="text-right">Total: EGP {(total / 100).toFixed(2)}</span>
        <Link href="/checkout" className="inline-flex items-center rounded-md bg-black px-4 py-2 text-white">
          {t('checkout')} <ChevronRight className="ml-1 h-4 w-4" />
        </Link>
      </div>
    </main>
  );
}

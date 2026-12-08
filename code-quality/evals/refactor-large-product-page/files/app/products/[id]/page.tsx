'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ProductCard } from '@/components/ProductCard';

type Review = { id: string; author: string; rating: number; text: string; createdAt: string };
type Product = {
  id: string;
  name: string;
  description: string;
  price: number;
  salePercent: number | null;
  images: string[];
  sizes: { label: string; stock: number }[];
  specs: { label: string; value: string }[];
  related: { id: string; name: string; price: number; image: string }[];
};

const FAQS = [
  {
    q: "How long does delivery take?",
    a: "Cairo and Giza: 1-2 working days. Other governorates: 3-5 working days.",
  },
  {
    q: "Can I return the product?",
    a: "Yes, within 14 days if it is unused and in the original box.",
  },
  {
    q: "Is cash on delivery available?",
    a: "Yes, for orders under 5,000 EGP.",
  },
  {
    q: "How do I pick my size?",
    a: "Use the size guide below; if you are between two sizes, pick the larger one.",
  },
  {
    q: "Is the color exactly like the photo?",
    a: "Colors can look slightly different depending on your screen.",
  },
  {
    q: "Do you ship outside Egypt?",
    a: "Not yet. We only ship inside Egypt for now.",
  },
  {
    q: "Can I change my order after placing it?",
    a: "Yes, within 2 hours by contacting support.",
  },
  {
    q: "How do I wash it?",
    a: "Cold wash, inside out, do not tumble dry.",
  },
  {
    q: "Do you have a warranty?",
    a: "Manufacturing defects are covered for 30 days.",
  },
  {
    q: "Can I pay in installments?",
    a: "Yes, with valU and Sympl at checkout for orders above 1,000 EGP.",
  },
  {
    q: "Is there a gift wrap option?",
    a: "Yes, add a note at checkout and we wrap it for free.",
  },
  {
    q: "Where is my order?",
    a: "You get a tracking link by SMS once the order ships.",
  },
];

const SIZE_GUIDE = [
  { size: 'XS', chest: '80-84', waist: '64-68', height: '165' },
  { size: 'S', chest: '85-89', waist: '69-73', height: '168' },
  { size: 'M', chest: '90-95', waist: '74-79', height: '172' },
  { size: 'L', chest: '96-101', waist: '80-85', height: '176' },
  { size: 'XL', chest: '102-107', waist: '86-91', height: '180' },
  { size: 'XXL', chest: '108-114', waist: '92-98', height: '184' },
  { size: '3XL', chest: '115-121', waist: '99-105', height: '187' },
];

export default function ProductPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeImage, setActiveImage] = useState(0);
  const [size, setSize] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [reviewPage, setReviewPage] = useState(1);
  const [hasMoreReviews, setHasMoreReviews] = useState(false);
  const [reviewText, setReviewText] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [showSizeGuide, setShowSizeGuide] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`/api/products/${params.id}`)
      .then((res) => {
        if (!res.ok) throw new Error(res.status === 404 ? 'not_found' : 'failed');
        return res.json();
      })
      .then((data: Product) => {
        if (!cancelled) setProduct(data);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [params.id]);

  useEffect(() => {
    fetch(`/api/products/${params.id}/reviews?page=${reviewPage}`)
      .then((res) => res.json())
      .then((data: { items: Review[]; hasMore: boolean }) => {
        setReviews((prev) => (reviewPage === 1 ? data.items : [...prev, ...data.items]));
        setHasMoreReviews(data.hasMore);
      })
      .catch(() => setHasMoreReviews(false));
  }, [params.id, reviewPage]);

  if (loading) {
    return (
      <main className="mx-auto max-w-6xl p-4">
        <div className="grid gap-8 md:grid-cols-2">
          <div className="aspect-square animate-pulse rounded bg-gray-200" />
          <div className="space-y-4">
            <div className="h-8 w-2/3 animate-pulse rounded bg-gray-200" />
            <div className="h-6 w-1/3 animate-pulse rounded bg-gray-200" />
            <div className="h-24 animate-pulse rounded bg-gray-200" />
          </div>
        </div>
      </main>
    );
  }

  if (error === 'not_found' || !product) {
    return (
      <main className="mx-auto max-w-6xl p-4 text-center">
        <h1 className="text-xl font-semibold">Product not found</h1>
        <button className="mt-4 underline" onClick={() => router.push('/products')}>
          Back to products
        </button>
      </main>
    );
  }

  if (error) {
    return (
      <main className="mx-auto max-w-6xl p-4 text-center">
        <p>Something went wrong while loading this product.</p>
        <button className="mt-4 underline" onClick={() => location.reload()}>
          Try again
        </button>
      </main>
    );
  }

  // price: sale applied first, then VAT 14%, rounded to piasters
  const basePrice = product.salePercent ? product.price * (1 - product.salePercent / 100) : product.price;
  const unitPrice = Math.round(basePrice * 1.14 * 100) / 100;
  const lineTotal = Math.round(unitPrice * qty * 100) / 100;
  const oldPrice = product.salePercent ? Math.round(product.price * 1.14 * 100) / 100 : null;
  const selectedSize = product.sizes.find((s) => s.label === size);
  const maxQty = selectedSize ? Math.min(selectedSize.stock, 10) : 10;
  const averageRating = reviews.length
    ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length) * 10) / 10
    : null;

  async function addToCart() {
    if (!size) return;
    setAdding(true);
    try {
      const res = await fetch('/api/cart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: product!.id, size, qty }),
      });
      if (!res.ok) throw new Error('add_failed');
      setAdded(true);
      setTimeout(() => setAdded(false), 2000);
    } catch {
      alert('Could not add to cart. Please try again.');
    } finally {
      setAdding(false);
    }
  }

  async function submitReview(e: React.FormEvent) {
    e.preventDefault();
    setReviewError(null);
    if (reviewText.trim().length < 10) {
      setReviewError('Please write at least 10 characters.');
      return;
    }
    const res = await fetch(`/api/products/${params.id}/reviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rating: reviewRating, text: reviewText.trim() }),
    });
    if (res.status === 401) {
      router.push(`/login?next=/products/${params.id}`);
      return;
    }
    if (!res.ok) {
      setReviewError('Could not save your review. Please try again.');
      return;
    }
    const saved: Review = await res.json();
    setReviews((prev) => [saved, ...prev]);
    setReviewText('');
    setReviewRating(5);
  }

  return (
    <main className="mx-auto max-w-6xl p-4">
      <div className="grid gap-8 md:grid-cols-2">
        {/* gallery */}
        <section>
          <img
            src={product.images[activeImage]}
            alt={product.name}
            className="aspect-square w-full rounded object-cover"
          />
          <div className="mt-3 flex gap-2 overflow-x-auto">
            {product.images.map((src, i) => (
              <button
                key={src}
                onClick={() => setActiveImage(i)}
                className={`h-16 w-16 shrink-0 overflow-hidden rounded border ${i === activeImage ? 'border-black' : 'border-transparent'}`}
                aria-label={`Show image ${i + 1}`}
              >
                <img src={src} alt="" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        </section>

        {/* info */}
        <section>
          <h1 className="text-2xl font-bold">{product.name}</h1>
          {averageRating !== null && (
            <p className="mt-1 text-sm text-gray-600">
              {averageRating} / 5 ({reviews.length} reviews)
            </p>
          )}
          <div className="mt-3 flex items-baseline gap-3">
            <span className="text-2xl font-semibold">{unitPrice.toFixed(2)} EGP</span>
            {oldPrice !== null && (
              <span className="text-gray-500 line-through">{oldPrice.toFixed(2)} EGP</span>
            )}
            {product.salePercent && (
              <span className="rounded bg-red-100 px-2 py-0.5 text-sm text-red-700">-{product.salePercent}%</span>
            )}
          </div>
          <p className="mt-1 text-xs text-gray-500">Price includes 14% VAT</p>
          <p className="mt-4 whitespace-pre-line">{product.description}</p>

          {/* size */}
          <div className="mt-6">
            <div className="flex items-center justify-between">
              <span className="font-medium">Size</span>
              <button className="text-sm underline" onClick={() => setShowSizeGuide(true)}>
                Size guide
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {product.sizes.map((s) => (
                <button
                  key={s.label}
                  disabled={s.stock === 0}
                  onClick={() => {
                    setSize(s.label);
                    setQty(1);
                  }}
                  className={`min-w-12 rounded border px-3 py-2 ${size === s.label ? 'border-black bg-black text-white' : ''} ${s.stock === 0 ? 'opacity-40' : ''}`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            {selectedSize && selectedSize.stock <= 3 && (
              <p className="mt-2 text-sm text-orange-600">Only {selectedSize.stock} left</p>
            )}
          </div>

          {/* quantity + add to cart */}
          <div className="mt-6 flex items-center gap-3">
            <div className="flex items-center rounded border">
              <button className="px-3 py-2" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Decrease">
                -
              </button>
              <span className="w-8 text-center">{qty}</span>
              <button className="px-3 py-2" onClick={() => setQty((q) => Math.min(maxQty, q + 1))} aria-label="Increase">
                +
              </button>
            </div>
            <button
              onClick={addToCart}
              disabled={!size || adding}
              className="flex-1 rounded bg-black px-4 py-3 text-white disabled:opacity-50"
            >
              {adding ? 'Adding…' : added ? 'Added ✓' : `Add to cart · ${lineTotal.toFixed(2)} EGP`}
            </button>
          </div>
          {!size && <p className="mt-2 text-sm text-gray-500">Choose a size first</p>}

          {/* specs */}
          <table className="mt-8 w-full text-sm">
            <tbody>
              {product.specs.map((s) => (
                <tr key={s.label} className="border-b">
                  <th className="py-2 text-start font-medium">{s.label}</th>
                  <td className="py-2">{s.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      {/* size guide modal */}
      {showSizeGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded bg-white p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Size guide (cm)</h2>
              <button onClick={() => setShowSizeGuide(false)} aria-label="Close">
                ✕
              </button>
            </div>
            <table className="mt-4 w-full text-sm">
              <thead>
                <tr>
                  <th className="text-start">Size</th>
                  <th className="text-start">Chest</th>
                  <th className="text-start">Waist</th>
                  <th className="text-start">Height</th>
                </tr>
              </thead>
              <tbody>
                {SIZE_GUIDE.map((row) => (
                  <tr key={row.size} className="border-t">
                    <td className="py-1">{row.size}</td>
                    <td className="py-1">{row.chest}</td>
                    <td className="py-1">{row.waist}</td>
                    <td className="py-1">{row.height}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* reviews */}
      <section className="mt-12">
        <h2 className="text-xl font-semibold">Reviews</h2>
        {reviews.length === 0 && <p className="mt-2 text-gray-500">No reviews yet. Be the first!</p>}
        <ul className="mt-4 space-y-4">
          {reviews.map((r) => (
            <li key={r.id} className="rounded border p-4">
              <div className="flex items-center justify-between">
                <span className="font-medium">{r.author}</span>
                <span className="text-sm">{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span>
              </div>
              <p className="mt-2">{r.text}</p>
              <p className="mt-1 text-xs text-gray-500">{new Date(r.createdAt).toLocaleDateString('en-GB')}</p>
            </li>
          ))}
        </ul>
        {hasMoreReviews && (
          <button className="mt-4 underline" onClick={() => setReviewPage((p) => p + 1)}>
            Show more reviews
          </button>
        )}

        <form onSubmit={submitReview} className="mt-8 space-y-3 rounded border p-4">
          <h3 className="font-semibold">Write a review</h3>
          <label className="block">
            <span className="text-sm">Rating</span>
            <select
              value={reviewRating}
              onChange={(e) => setReviewRating(Number(e.target.value))}
              className="mt-1 block rounded border p-2"
            >
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n} stars
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-sm">Your review</span>
            <textarea
              value={reviewText}
              onChange={(e) => setReviewText(e.target.value)}
              rows={4}
              className="mt-1 block w-full rounded border p-2"
            />
          </label>
          {reviewError && <p className="text-sm text-red-600">{reviewError}</p>}
          <button type="submit" className="rounded bg-black px-4 py-2 text-white">
            Submit review
          </button>
        </form>
      </section>

      {/* FAQ */}
      <section className="mt-12">
        <h2 className="text-xl font-semibold">Questions</h2>
        <ul className="mt-4 divide-y rounded border">
          {FAQS.map((f, i) => (
            <li key={f.q}>
              <button
                className="flex w-full items-center justify-between p-4 text-start"
                onClick={() => setOpenFaq(openFaq === i ? null : i)}
                aria-expanded={openFaq === i}
              >
                <span>{f.q}</span>
                <span>{openFaq === i ? '−' : '+'}</span>
              </button>
              {openFaq === i && <p className="px-4 pb-4 text-gray-700">{f.a}</p>}
            </li>
          ))}
        </ul>
      </section>

      {/* related */}
      {product.related.length > 0 && (
        <section className="mt-12">
          <h2 className="text-xl font-semibold">You may also like</h2>
          <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
            {product.related.map((p) => (
              <ProductCard
                key={p.id}
                id={p.id}
                name={p.name}
                price={Math.round((p.price * 1.14) * 100) / 100}
                image={p.image}
              />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

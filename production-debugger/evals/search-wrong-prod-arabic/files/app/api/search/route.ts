import { NextResponse } from 'next/server';
import { getActiveProducts } from '@/lib/catalog';
import { searchProducts } from '@/lib/search';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get('q') ?? '';
  const products = await getActiveProducts();
  return NextResponse.json({ results: searchProducts(products, q) });
}

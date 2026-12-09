import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireVendor } from '@/lib/auth';
import { syncProduct } from '@/lib/search-sync';

export async function POST(req: Request) {
  const vendor = await requireVendor();
  const body = await req.json();
  const { data, error } = await db
    .from('products')
    .insert({ vendor_id: vendor.id, title: body.title, description: body.description, price_cents: body.price_cents, cost_cents: body.cost_cents, supplier_phone: body.supplier_phone, is_published: body.is_published ?? false })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await syncProduct(data);
  return NextResponse.json(data, { status: 201 });
}

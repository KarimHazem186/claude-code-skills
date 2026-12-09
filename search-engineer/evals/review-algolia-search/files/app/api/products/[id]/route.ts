import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireVendor } from '@/lib/auth';
import { syncProduct } from '@/lib/search-sync';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const vendor = await requireVendor();
  const body = await req.json();
  const { data, error } = await db
    .from('products')
    .update({ title: body.title, description: body.description, price_cents: body.price_cents, is_published: body.is_published })
    .eq('id', id)
    .eq('vendor_id', vendor.id)
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await syncProduct(data);
  return NextResponse.json(data);
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const vendor = await requireVendor();
  const { error } = await db.from('products').delete().eq('id', id).eq('vendor_id', vendor.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return new NextResponse(null, { status: 204 });
}

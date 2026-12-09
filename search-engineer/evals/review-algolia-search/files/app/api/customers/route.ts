import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireVendor } from '@/lib/auth';
import { syncCustomer } from '@/lib/search-sync';

export async function POST(req: Request) {
  const vendor = await requireVendor();
  const body = await req.json();
  const { data, error } = await db
    .from('customers')
    .insert({ vendor_id: vendor.id, full_name: body.full_name, email: body.email, phone: body.phone })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await syncCustomer(data);
  return NextResponse.json(data, { status: 201 });
}

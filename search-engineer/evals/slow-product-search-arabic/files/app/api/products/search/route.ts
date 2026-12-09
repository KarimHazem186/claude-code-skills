import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get('q') ?? '';

  const { data, count, error } = await supabase
    .from('products')
    .select('*', { count: 'exact' })
    .eq('is_active', true)
    .ilike('name', `%${q}%`)
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ products: data, count });
}

import { createClient } from '@/lib/supabase/server';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: 'UNAUTHORIZED' }, { status: 401 });

  const { data, error } = await supabase.rpc('cancel_order', { p_order: id });
  if (error) return Response.json({ error: 'ERROR' }, { status: 400 });
  return Response.json({ ok: data === true });
}

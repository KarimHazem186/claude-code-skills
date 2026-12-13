import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';

const Body = z.object({
  items: z.array(z.object({ product_id: z.string().uuid(), qty: z.number().int().min(1).max(10) })).min(1),
  address: z.string().min(5).max(500),
  phone: z.string().min(8).max(20),
}).strict();

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: 'UNAUTHORIZED' }, { status: 401 });

  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return Response.json({ error: 'INVALID' }, { status: 400 });

  const { data, error } = await supabase.rpc('place_order', {
    p_lines: parsed.data.items,
    p_address: parsed.data.address,
    p_phone: parsed.data.phone,
  });
  if (error) {
    const out = error.message.startsWith('out_of_stock');
    return Response.json({ error: out ? 'OUT_OF_STOCK' : 'ERROR' }, { status: out ? 409 : 400 });
  }
  return Response.json({ id: data });
}

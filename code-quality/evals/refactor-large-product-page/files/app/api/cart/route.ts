import { z } from 'zod';

const Body = z.object({ productId: z.string(), size: z.string(), qty: z.number().int().min(1).max(10) });

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'invalid_input' }, { status: 400 });
  // cart persistence omitted in this fixture
  return Response.json({ ok: true });
}

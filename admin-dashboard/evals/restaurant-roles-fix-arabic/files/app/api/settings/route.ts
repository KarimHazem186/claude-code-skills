import { prisma } from '@/lib/db';
import { getCurrentUser } from '@/lib/session';

export async function PUT(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role === 'customer') return new Response(null, { status: 403 });
  const { key, value } = await req.json();
  await prisma.setting.upsert({ where: { key }, update: { value: String(value) }, create: { key, value: String(value) } });
  return Response.json({ ok: true });
}

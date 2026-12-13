import { z } from 'zod';
import { requireRole, HttpError } from '@/lib/guard';
import { prisma } from '@/lib/db';

const Body = z
  .object({
    name: z.string().min(1).optional(),
    priceCents: z.number().int().positive().optional(),
    stock: z.number().int().min(0).optional(),
  })
  .strict();

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireRole(['OWNER', 'MANAGER']);
  } catch (e) {
    return new Response(null, { status: e instanceof HttpError ? e.status : 500 });
  }
  const { id } = await params;
  const data = Body.parse(await req.json());
  const product = await prisma.product.update({
    where: { id },
    data,
    select: { id: true, name: true, priceCents: true, stock: true },
  });
  return Response.json(product);
}

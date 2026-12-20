import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireStaff } from '@/lib/auth';

const Patch = z.object({ amount: z.number().int().positive().optional(), note: z.string().max(200).optional() });

// staff fix typos in receipts
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  const body = Patch.parse(await req.json());
  const receipt = await prisma.receipt.update({ where: { id: Number(id) }, data: body });
  return Response.json(receipt);
}

// remove a receipt entered by mistake
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  await prisma.receipt.delete({ where: { id: Number(id) } });
  return Response.json({ ok: true });
}

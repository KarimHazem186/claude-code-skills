import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth';

const Patch = z.object({ amount: z.number().int().positive().optional(), date: z.string().optional() });

// correct a receipt (amount or date)
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const b = Patch.parse(await req.json());
  const receipt = await prisma.receipt.update({
    where: { id: Number(id) },
    data: { amount: b.amount, date: b.date ? new Date(b.date) : undefined },
  });
  return Response.json(receipt);
}

import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireStaff } from '@/lib/auth';

const Body = z.object({ amount: z.number().positive() }); // EGP

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  const b = Body.parse(await req.json());
  const inst = await prisma.installment.findUniqueOrThrow({ where: { id: Number(id) } });
  const paidAmount = inst.paidAmount + b.amount;
  await prisma.installment.update({
    where: { id: inst.id },
    data: { paidAmount, status: paidAmount >= inst.amount ? 'paid' : inst.status },
  });
  return Response.json({ ok: true });
}

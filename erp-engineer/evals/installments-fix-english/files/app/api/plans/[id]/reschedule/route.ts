import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireStaff } from '@/lib/auth';
import { buildSchedule } from '@/lib/installments';

const Body = z.object({ months: z.number().int().min(1).max(60), startDate: z.string() });

// customer asked for more months: spread the plan again
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireStaff(['owner', 'manager']);
  const { id } = await params;
  const b = Body.parse(await req.json());
  const plan = await prisma.installmentPlan.findUniqueOrThrow({ where: { id: Number(id) }, include: { installments: true } });
  const rows = buildSchedule(plan.total, plan.installments.length, new Date(b.startDate));
  await prisma.$transaction(
    plan.installments.map((inst, i) =>
      prisma.installment.update({ where: { id: inst.id }, data: { amount: rows[i].amount, dueDate: rows[i].dueDate, status: 'pending' } }),
    ),
  );
  await prisma.installmentPlan.update({ where: { id: plan.id }, data: { months: b.months, startDate: new Date(b.startDate) } });
  return Response.json({ ok: true });
}

import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireStaff } from '@/lib/auth';
import { buildSchedule } from '@/lib/installments';

const Body = z.object({
  saleId: z.number().int(),
  customerId: z.number().int(),
  total: z.number().positive(),   // EGP
  months: z.number().int().min(1).max(60),
  startDate: z.string(),           // YYYY-MM-DD
});

export async function POST(req: Request) {
  await requireStaff(['owner', 'manager']);
  const b = Body.parse(await req.json());
  const start = new Date(b.startDate);
  const plan = await prisma.installmentPlan.create({
    data: {
      saleId: b.saleId, customerId: b.customerId, total: b.total, months: b.months, startDate: start,
      installments: { create: buildSchedule(b.total, b.months, start) },
    },
    include: { installments: true },
  });
  return Response.json(plan, { status: 201 });
}

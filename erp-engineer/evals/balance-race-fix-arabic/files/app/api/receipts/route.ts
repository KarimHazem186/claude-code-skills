import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireStaff } from '@/lib/auth';

const Body = z.object({
  customerId: z.number().int(),
  amount: z.number().int().positive(), // piasters
  method: z.enum(['cash', 'card', 'instapay']).default('cash'),
  note: z.string().max(200).optional(),
});

export async function POST(req: Request) {
  const staff = await requireStaff();
  const body = Body.parse(await req.json());

  const customer = await prisma.customer.findUnique({ where: { id: body.customerId } });
  if (!customer) return Response.json({ error: 'not_found' }, { status: 404 });

  const receipt = await prisma.receipt.create({
    data: { customerId: customer.id, amount: body.amount, method: body.method, note: body.note, createdBy: staff.id },
  });
  await prisma.customer.update({
    where: { id: customer.id },
    data: { balance: customer.balance - body.amount },
  });

  return Response.json({ id: receipt.id, balance: customer.balance - body.amount }, { status: 201 });
}

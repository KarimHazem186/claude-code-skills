import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireStaff } from '@/lib/auth';

const Body = z.object({ customerId: z.number().int(), total: z.number().int().positive() });

export async function POST(req: Request) {
  await requireStaff();
  const body = Body.parse(await req.json());
  const customer = await prisma.customer.findUnique({ where: { id: body.customerId } });
  if (!customer) return Response.json({ error: 'not_found' }, { status: 404 });
  const invoice = await prisma.invoice.create({ data: { customerId: customer.id, total: body.total } });
  await prisma.customer.update({ where: { id: customer.id }, data: { balance: customer.balance + body.total } });
  return Response.json({ id: invoice.id }, { status: 201 });
}

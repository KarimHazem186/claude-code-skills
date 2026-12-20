import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth';

const Body = z.object({
  saleId: z.number().int(),
  customerId: z.number().int(),
  bank: z.string(),
  number: z.string(),
  amount: z.number().int().positive(), // piasters
  dueDate: z.string(),
});

// customer hands over post-dated cheques for the rest of the price
export async function POST(req: Request) {
  const user = await requireUser();
  const b = Body.parse(await req.json());
  const result = await prisma.$transaction(async (tx) => {
    const receipt = await tx.receipt.create({
      data: { customerId: b.customerId, saleId: b.saleId, amount: b.amount, method: 'cheque', date: new Date(), createdBy: user.id },
    });
    const cheque = await tx.cheque.create({
      data: { saleId: b.saleId, receiptId: receipt.id, bank: b.bank, number: b.number, amount: b.amount, dueDate: new Date(b.dueDate), status: 'cleared' },
    });
    await tx.sale.update({ where: { id: b.saleId }, data: { paid: true } });
    return cheque;
  });
  return Response.json(result, { status: 201 });
}

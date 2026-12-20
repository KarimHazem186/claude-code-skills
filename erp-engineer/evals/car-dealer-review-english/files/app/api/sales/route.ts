import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { buildInstallments } from '@/lib/installments';

const Body = z.object({
  carId: z.number().int(),
  customerId: z.number().int(),
  price: z.number().int().positive(),        // piasters
  downPayment: z.number().int().nonnegative(),
  months: z.number().int().min(0).max(60),
  firstDue: z.string(),                       // YYYY-MM-DD
});

export async function POST(req: Request) {
  const user = await requireUser();
  const b = Body.parse(await req.json());
  const sale = await prisma.$transaction(async (tx) => {
    const sold = await tx.car.updateMany({ where: { id: b.carId, status: 'in_stock', branchId: user.branchId }, data: { status: 'sold' } });
    if (sold.count !== 1) throw new Response('Car not available', { status: 409 });
    const sale = await tx.sale.create({ data: { carId: b.carId, customerId: b.customerId, price: b.price, downPayment: b.downPayment } });
    await tx.invoice.create({ data: { saleId: sale.id, customerId: b.customerId, total: b.price, date: new Date() } });
    if (b.months > 0) {
      const rows = buildInstallments((b.price - b.downPayment) / 100, b.months, new Date(b.firstDue));
      await tx.installment.createMany({ data: rows.map((r) => ({ ...r, saleId: sale.id })) });
    }
    return sale;
  });
  return Response.json({ id: sale.id }, { status: 201 });
}

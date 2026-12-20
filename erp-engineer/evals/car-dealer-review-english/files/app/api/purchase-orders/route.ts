import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth';

const Body = z.object({
  supplierId: z.number().int(),
  cars: z.array(z.object({ chassisNo: z.string(), model: z.string(), year: z.number().int(), costPrice: z.number().int(), listPrice: z.number().int() })),
});

// order cars from the supplier; they show in stock right away so sales can start selling them
export async function POST(req: Request) {
  const user = await requireUser();
  const b = Body.parse(await req.json());
  const po = await prisma.$transaction(async (tx) => {
    const po = await tx.purchaseOrder.create({ data: { supplierId: b.supplierId, branchId: user.branchId } });
    await tx.car.createMany({ data: b.cars.map((c) => ({ ...c, branchId: user.branchId, status: 'in_stock', poId: po.id })) });
    return po;
  });
  return Response.json({ id: po.id }, { status: 201 });
}

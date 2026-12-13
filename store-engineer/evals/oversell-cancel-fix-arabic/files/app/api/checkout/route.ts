import { z } from 'zod';
import { prisma } from '@/lib/db';
import { computeTotals } from '@/lib/pricing';
import { getCustomerId } from '@/lib/session';

const Body = z.object({
  items: z.array(z.object({ productId: z.string(), qty: z.number().int().min(1).max(10) })).min(1),
  governorate: z.string(),
  couponCode: z.string().optional(),
}).strict();

export async function POST(req: Request) {
  const customerId = await getCustomerId();
  if (!customerId) return Response.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  const body = Body.parse(await req.json());

  try {
    const order = await prisma.$transaction(async (tx) => {
      const totals = await computeTotals(tx, body.items, body.governorate, body.couponCode);

      for (const line of totals.lines) {
        const product = await tx.product.findUnique({ where: { id: line.productId } });
        if (!product || product.stock < line.qty) throw new Error(`OUT_OF_STOCK:${line.productId}`);
        await tx.product.update({
          where: { id: line.productId },
          data: { stock: product.stock - line.qty },
        });
      }

      if (totals.couponId) {
        const used = await tx.coupon.updateMany({
          where: { id: totals.couponId, usedCount: { lt: prisma.coupon.fields.maxUses } },
          data: { usedCount: { increment: 1 } },
        });
        if (used.count !== 1) throw new Error('COUPON_LIMIT');
      }

      return tx.order.create({
        data: {
          customerId,
          governorate: body.governorate,
          subtotal: totals.subtotal,
          discount: totals.discount,
          shippingFee: totals.shippingFee,
          total: totals.total,
          couponId: totals.couponId,
          items: { create: totals.lines.map((l) => ({ productId: l.productId, name: l.name, unitPrice: l.unitPrice, quantity: l.qty })) },
        },
      });
    });
    return Response.json({ id: order.id, total: order.total });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'ERROR';
    return Response.json({ error: msg }, { status: msg.startsWith('OUT_OF_STOCK') || msg === 'COUPON_LIMIT' ? 409 : 400 });
  }
}

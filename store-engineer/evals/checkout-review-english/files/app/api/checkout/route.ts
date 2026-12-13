import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { computeVat } from '@/lib/vat';

type Line = { productId: string; quantity: number; price: number };

export async function POST(req: Request) {
  const user = await requireUser();
  const { items, total, shippingFee, governorate, couponCode } = (await req.json()) as {
    items: Line[]; total: number; shippingFee: number; governorate: string; couponCode?: string;
  };

  if (couponCode) {
    const coupon = await prisma.coupon.findUnique({ where: { code: couponCode } });
    const now = new Date();
    if (!coupon || coupon.startsAt > now || coupon.endsAt < now) {
      return Response.json({ error: 'COUPON_INVALID' }, { status: 400 });
    }
    if (coupon.usedCount >= coupon.maxUses) {
      return Response.json({ error: 'COUPON_USED_UP' }, { status: 400 });
    }
  }

  const vat = computeVat(total / 100);

  const order = await prisma.$transaction(async (tx) => {
    for (const item of items) {
      const r = await tx.product.updateMany({
        where: { id: item.productId, stock: { gte: item.quantity } },
        data: { stock: { decrement: item.quantity } },
      });
      if (r.count !== 1) throw new Error('OUT_OF_STOCK');
    }
    return tx.order.create({
      data: {
        userId: user.id,
        governorate,
        shippingFee,
        vat: Math.round(vat * 100),
        total,
        couponCode,
        items: { create: items.map((i) => ({ productId: i.productId, quantity: i.quantity, unitPrice: i.price })) },
      },
    });
  });

  if (couponCode) {
    await prisma.coupon.update({ where: { code: couponCode }, data: { usedCount: { increment: 1 } } });
  }

  return Response.json({ id: order.id, total: order.total });
}

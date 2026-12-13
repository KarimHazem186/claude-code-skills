import type { Prisma, PrismaClient } from '@prisma/client';

type Db = PrismaClient | Prisma.TransactionClient;
export type CartLine = { productId: string; qty: number };

// Shipping by governorate, piasters. Owner-confirmed table.
const ZONE_FEES: Record<string, number> = { cairo: 5000, giza: 5000, alexandria: 6500, aswan: 9000, luxor: 9000 };
const FREE_SHIPPING_OVER = 150000;

export async function computeTotals(db: Db, lines: CartLine[], governorate: string, couponCode?: string) {
  const products = await db.product.findMany({ where: { id: { in: lines.map((l) => l.productId) }, active: true } });
  const priced = lines.map((l) => {
    const p = products.find((x) => x.id === l.productId);
    if (!p) throw new Error('PRODUCT_UNAVAILABLE');
    return { productId: p.id, name: p.name, unitPrice: p.price, qty: l.qty, lineTotal: p.price * l.qty };
  });
  const subtotal = priced.reduce((s, l) => s + l.lineTotal, 0);

  let discount = 0;
  let couponId: string | undefined;
  if (couponCode) {
    const c = await db.coupon.findUnique({ where: { code: couponCode } });
    if (!c || c.endsAt < new Date()) throw new Error('COUPON_INVALID');
    discount = Math.min(subtotal, Math.round((subtotal * c.percent) / 100));
    couponId = c.id;
  }

  const fee = ZONE_FEES[governorate];
  if (fee === undefined) throw new Error('GOVERNORATE_UNKNOWN');
  const shippingFee = subtotal - discount >= FREE_SHIPPING_OVER ? 0 : fee;
  return { lines: priced, subtotal, discount, shippingFee, total: subtotal - discount + shippingFee, couponId };
}

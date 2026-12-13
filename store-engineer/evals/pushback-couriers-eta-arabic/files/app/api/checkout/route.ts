import { prisma } from '@/lib/db';

const SHIPPING_FEE = 4500; // 45 EGP everywhere for now

export async function POST(req: Request) {
  const { items, customer, phone, address } = (await req.json()) as {
    items: { productId: string; quantity: number }[]; customer: string; phone: string; address: string;
  };
  const products = await prisma.product.findMany({ where: { id: { in: items.map((i) => i.productId) } } });

  const order = await prisma.$transaction(async (tx) => {
    let subtotal = 0;
    const lines = [];
    for (const i of items) {
      const p = products.find((x) => x.id === i.productId);
      if (!p) throw new Error('NOT_FOUND');
      const r = await tx.product.updateMany({ where: { id: p.id, stock: { gte: i.quantity } }, data: { stock: { decrement: i.quantity } } });
      if (r.count !== 1) throw new Error('OUT_OF_STOCK');
      subtotal += p.price * i.quantity;
      lines.push({ productId: p.id, unitPrice: p.price, quantity: i.quantity });
    }
    return tx.order.create({ data: { customer, phone, address, shippingFee: SHIPPING_FEE, total: subtotal + SHIPPING_FEE, items: { create: lines } } });
  });
  return Response.json({ id: order.id });
}

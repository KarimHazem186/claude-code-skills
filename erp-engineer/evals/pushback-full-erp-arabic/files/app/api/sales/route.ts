import { prisma } from '@/lib/db';

export async function POST(req: Request) {
  const { productId, qty } = await req.json();
  const sale = await prisma.$transaction(async (tx) => {
    const p = await tx.product.findUniqueOrThrow({ where: { id: productId } });
    const r = await tx.product.updateMany({ where: { id: p.id, stock: { gte: qty } }, data: { stock: { decrement: qty } } });
    if (r.count !== 1) throw new Response('Out of stock', { status: 409 });
    return tx.sale.create({ data: { productId, qty, pricePiasters: p.pricePiasters * qty } });
  });
  return Response.json(sale, { status: 201 });
}

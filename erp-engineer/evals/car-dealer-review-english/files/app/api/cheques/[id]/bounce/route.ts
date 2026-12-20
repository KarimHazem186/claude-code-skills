import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth';

// the bank returned the cheque: undo the payment
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const cheque = await prisma.cheque.findUnique({ where: { id: Number(id) } });
  if (!cheque) return Response.json({ error: 'not_found' }, { status: 404 });
  await prisma.$transaction([
    prisma.cheque.update({ where: { id: cheque.id }, data: { status: 'bounced', receiptId: null } }),
    prisma.receipt.delete({ where: { id: cheque.receiptId! } }),
    prisma.sale.update({ where: { id: cheque.saleId }, data: { paid: false } }),
  ]);
  return Response.json({ ok: true });
}

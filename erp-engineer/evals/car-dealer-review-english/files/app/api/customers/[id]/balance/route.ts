import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth';

// what the customer still owes: invoices minus receipts, computed from the documents
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const customerId = Number(id);
  const [inv, rec] = await Promise.all([
    prisma.invoice.aggregate({ _sum: { total: true }, where: { customerId } }),
    prisma.receipt.aggregate({ _sum: { amount: true }, where: { customerId } }),
  ]);
  const balance = (inv._sum.total ?? 0) - (rec._sum.amount ?? 0);
  return Response.json({ customerId, balancePiasters: balance });
}

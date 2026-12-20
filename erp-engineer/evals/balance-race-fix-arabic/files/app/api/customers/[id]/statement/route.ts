import { prisma } from '@/lib/db';
import { requireStaff } from '@/lib/auth';

// كشف حساب: invoices and receipts in date order with a running balance
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  const customerId = Number(id);
  const [customer, invoices, receipts] = await Promise.all([
    prisma.customer.findUnique({ where: { id: customerId } }),
    prisma.invoice.findMany({ where: { customerId } }),
    prisma.receipt.findMany({ where: { customerId } }),
  ]);
  if (!customer) return Response.json({ error: 'not_found' }, { status: 404 });

  const rows = [
    ...invoices.map((i) => ({ date: i.createdAt, type: 'invoice', ref: i.id, debit: i.total, credit: 0 })),
    ...receipts.map((r) => ({ date: r.createdAt, type: 'receipt', ref: r.id, debit: 0, credit: r.amount })),
  ].sort((a, b) => a.date.getTime() - b.date.getTime());

  let running = 0;
  const lines = rows.map((r) => ({ ...r, balance: (running += r.debit - r.credit) }));
  return Response.json({ customer: { id: customer.id, name: customer.name, balance: customer.balance }, lines });
}

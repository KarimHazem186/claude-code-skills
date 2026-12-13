import { prisma } from '@/lib/db';
import { requireRole } from '@/lib/require-role';

export async function GET() {
  await requireRole(['admin', 'staff']);
  const customers = await prisma.user.findMany({ where: { role: 'customer' } });
  const header = Object.keys(customers[0] ?? {}).join(',');
  const lines = customers.map((c) => Object.values(c).join(','));
  return new Response([header, ...lines].join('\n'), {
    headers: { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="customers.csv"' },
  });
}

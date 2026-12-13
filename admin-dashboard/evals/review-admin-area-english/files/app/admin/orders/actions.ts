'use server';

import { prisma } from '@/lib/db';
import { requireRole } from '@/lib/require-role';

export async function getAllOrders() {
  await requireRole(['admin', 'staff']);
  return prisma.order.findMany({
    orderBy: { createdAt: 'desc' },
    include: { customer: { select: { name: true, phone: true } } },
  });
}

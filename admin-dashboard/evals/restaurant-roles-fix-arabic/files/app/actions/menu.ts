'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import { getCurrentUser } from '@/lib/session';

export async function updatePrice(menuItemId: string, priceCents: number) {
  const user = await getCurrentUser();
  if (!user || !['owner', 'manager', 'cashier', 'admin'].includes(user.role)) throw new Error('forbidden');
  await prisma.menuItem.update({ where: { id: menuItemId }, data: { priceCents } });
  revalidatePath('/admin/menu');
}

'use server';
import { refundOrder } from '@/lib/refunds';
import { requireAdmin } from '@/lib/auth';

export async function refundAction(orderId: string, amountCents: number, reason: string, requestId: string) {
  const admin = await requireAdmin();
  return refundOrder(orderId, amountCents, reason, admin.id, requestId);
}

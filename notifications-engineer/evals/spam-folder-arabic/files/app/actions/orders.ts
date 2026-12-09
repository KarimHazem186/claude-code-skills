'use server';
import { createClient } from '@supabase/supabase-js';
import { sendReceipt } from '@/lib/email';

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

export async function markOrderDelivered(orderId: string) {
  const { data: order } = await supabase.from('orders').update({ status: 'delivered' }).eq('id', orderId).select('*, items:order_items(*)').single();
  if (!order) return;
  try {
    await sendReceipt({ id: order.id, email: order.email, customerName: order.customer_name, items: order.items, totalPiasters: order.total_piasters });
  } catch (e) {
    console.error('receipt error', e);
  }
}

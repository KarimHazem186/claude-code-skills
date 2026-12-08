import crypto from 'node:crypto';
import { db } from '@/lib/db';

const FIELDS = ['amount_cents', 'created_at', 'currency', 'error_occured', 'has_parent_transaction', 'id',
  'integration_id', 'is_3d_secure', 'is_auth', 'is_capture', 'is_refunded', 'is_standalone_payment',
  'is_voided', 'order.id', 'owner', 'pending', 'source_data.pan', 'source_data.sub_type', 'source_data.type', 'success'];
const get = (o: any, p: string) => p.split('.').reduce((v, k) => v?.[k], o);

export async function POST(req: Request) {
  const hmac = new URL(req.url).searchParams.get('hmac') ?? '';
  const { obj } = await req.json();
  const calc = crypto.createHmac('sha512', process.env.PAYMOB_HMAC_SECRET!).update(FIELDS.map((f) => String(get(obj, f))).join('')).digest('hex');
  if (calc.length !== hmac.length || !crypto.timingSafeEqual(Buffer.from(calc), Buffer.from(hmac))) {
    return new Response('invalid hmac', { status: 401 });
  }
  if (!obj.success) return new Response('ok');

  const orderId = obj.special_reference ?? obj.order?.merchant_order_id;
  const order = await db.order.findUnique({ where: { id: orderId } });
  if (!order || order.totalCents !== obj.amount_cents) return new Response('ok');

  await db.order.updateMany({
    where: { id: orderId, status: 'pending' },
    data: { status: 'paid', paidAt: new Date(), paymobTxId: String(obj.id) },
  });
  return new Response('ok');
}

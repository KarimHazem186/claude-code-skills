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
  if (calc.length !== hmac.length || !crypto.timingSafeEqual(Buffer.from(calc), Buffer.from(hmac))) return new Response('invalid', { status: 401 });
  if (!obj.success) return new Response('ok');
  const sub = await db.subscription.findUnique({ where: { id: obj.special_reference } });
  if (!sub || sub.amountCents !== obj.amount_cents) return new Response('ok');
  await db.subscription.updateMany({ where: { id: sub.id, status: 'pending' }, data: { status: 'active', paymobTxId: String(obj.id) } });
  return new Response('ok');
}

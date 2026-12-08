import crypto from 'node:crypto';
import { db } from '@/lib/db';

const FIELDS = ['amount_cents', 'created_at', 'currency', 'error_occured', 'has_parent_transaction', 'id',
  'integration_id', 'is_3d_secure', 'is_auth', 'is_capture', 'is_refunded', 'is_standalone_payment',
  'is_voided', 'order.id', 'owner', 'pending', 'source_data.pan', 'source_data.sub_type', 'source_data.type', 'success'];

const get = (o: any, p: string) => p.split('.').reduce((v, k) => v?.[k], o);

export async function POST(req: Request) {
  const hmac = new URL(req.url).searchParams.get('hmac');
  const body = await req.json();
  const obj = body.obj;
  const str = FIELDS.map((f) => String(get(obj, f))).join('');
  const calc = crypto.createHmac('sha512', process.env.PAYMOB_API_KEY!).update(str).digest('hex');
  if (calc !== hmac) {
    return new Response('invalid hmac', { status: 401 });
  }
  if (obj.success) {
    await db.order.update({ where: { id: obj.special_reference ?? obj.order.merchant_order_id }, data: { status: 'paid' } });
  }
  return new Response('ok');
}

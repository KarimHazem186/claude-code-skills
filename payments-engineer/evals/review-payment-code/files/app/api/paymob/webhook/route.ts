import crypto from 'node:crypto';
import { db } from '@/lib/db';

const FIELDS = ['amount_cents', 'created_at', 'currency', 'error_occured', 'has_parent_transaction', 'id',
  'integration_id', 'is_3d_secure', 'is_auth', 'is_capture', 'is_refunded', 'is_standalone_payment',
  'is_voided', 'order.id', 'owner', 'pending', 'source_data.pan', 'source_data.sub_type', 'source_data.type', 'success'];
const get = (o: any, p: string) => p.split('.').reduce((v, k) => v?.[k], o);

export async function POST(req: Request) {
  const hmac = new URL(req.url).searchParams.get('hmac') ?? '';
  const { obj } = await req.json();
  const calc = crypto.createHmac('sha512', process.env.PAYMOB_HMAC_SECRET!)
    .update(FIELDS.map((f) => String(get(obj, f) ?? '')).join('')).digest('hex');
  const a = Buffer.from(calc, 'hex'), b = Buffer.from(hmac, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return new Response('invalid', { status: 401 });

  if (obj.success === true && obj.pending === false) {
    const booking = await db.booking.update({ where: { id: obj.special_reference }, data: { status: 'paid' } });
    // loyalty: 5% back as credits
    await db.user.update({ where: { id: booking.userId }, data: { credits: { increment: booking.price * 0.05 } } });
  }
  return new Response('ok');
}

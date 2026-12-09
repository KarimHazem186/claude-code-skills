import crypto from 'node:crypto';

// Field order from Paymob's transaction callback HMAC docs.
const FIELDS = ['amount_cents', 'created_at', 'currency', 'error_occured', 'has_parent_transaction', 'id', 'integration_id', 'is_3d_secure', 'is_auth', 'is_capture', 'is_refunded', 'is_standalone_payment', 'is_voided', 'order.id', 'owner', 'pending', 'source_data.pan', 'source_data.sub_type', 'source_data.type', 'success'];

const pick = (obj: any, p: string) => p.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);

export function verifyPaymobHmac(obj: any, received: string) {
  const concatenated = FIELDS.map((f) => String(pick(obj, f))).join('');
  const expected = crypto.createHmac('sha512', process.env.PAYMOB_HMAC_SECRET!).update(concatenated).digest('hex');
  return received.length === expected.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(received));
}

export async function createPaymobIntention(order: { id: string; totalPiasters: number; email: string }) {
  // returns a checkout URL (implementation omitted)
  return `https://accept.paymob.com/unifiedcheckout/?order=${order.id}`;
}

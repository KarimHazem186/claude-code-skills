import { createClient } from '@supabase/supabase-js';
import { createPaymentKey } from '../../../lib/paymob';

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

export async function POST(req: Request) {
  const form = await req.json();
  const { data: address } = await admin.from('addresses').insert({
    user_id: form.user_id, governorate: form.governorate, city: form.city, street: form.street, building: form.building, notes: form.notes,
  }).select('id').single();
  // totals are computed on the server from the cart (omitted here)
  const { data: order } = await admin.from('orders').insert({ user_id: form.user_id, address_id: address!.id, total_piastres: 0, delivery_fee_piastres: 6000 }).select('id, total_piastres').single();
  const [first_name, ...rest] = String(form.full_name).split(' ');
  const token = await createPaymentKey({ id: order!.id, total: order!.total_piastres }, {
    first_name, last_name: rest.join(' ') || 'NA', phone_number: form.phone, email: form.email, city: form.city, street: form.street,
  });
  return Response.json({ iframeUrl: `https://accept.paymob.com/api/acceptance/iframes/${process.env.PAYMOB_IFRAME_ID}?payment_token=${token}` });
}

import { createClient } from 'npm:@supabase/supabase-js@2';

Deno.serve(async (req) => {
  const { booking_id } = await req.json();
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: booking } = await supabase.from('bookings').select('id, user_id, starts_at').eq('id', booking_id).single();
  const { data: tokens } = await supabase.from('push_tokens').select('token').eq('user_id', booking!.user_id);

  const messages = (tokens ?? []).map((t) => ({ to: t.token, title: 'Booking confirmed', body: `See you at ${booking!.starts_at}` }));
  await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(messages),
  });
  console.log('sent');
  return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json' } });
});

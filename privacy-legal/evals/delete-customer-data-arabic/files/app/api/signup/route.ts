import { createClient } from '../../../lib/supabase/server';
import { admin } from '../../../lib/supabase/admin';
import { addToAudience } from '../../../lib/email';
import { identifyUser } from '../../../lib/analytics';

export async function POST(req: Request) {
  const { email, password, full_name, phone, marketing_opt_in } = await req.json();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error || !data.user) return Response.json({ error: 'signup_failed' }, { status: 400 });

  await admin.from('profiles').insert({ id: data.user.id, full_name, phone, marketing_opt_in: !!marketing_opt_in });
  if (marketing_opt_in) await addToAudience(email, full_name.split(' ')[0]);
  identifyUser(data.user.id, { signup_source: 'web' });
  return Response.json({ ok: true });
}

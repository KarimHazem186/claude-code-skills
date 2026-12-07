import { NextResponse } from 'next/server';
import { z } from 'zod';
import { loginLimit } from '@/lib/ratelimit';
import { createClient } from '@/lib/supabase/server';

const body = z.object({ email: z.string().trim().toLowerCase().email().max(254), password: z.string().min(1).max(200) });

export async function POST(req: Request) {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ code: 'invalid_input' }, { status: 400 });

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0] ?? 'unknown';
  const { success, reset } = await loginLimit.limit(`${parsed.data.email}:${ip}`);
  if (!success) {
    const retryAfter = Math.max(1, Math.ceil((reset - Date.now()) / 1000));
    return NextResponse.json({ code: 'rate_limited' }, { status: 429, headers: { 'Retry-After': String(retryAfter) } });
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return NextResponse.json({ code: 'invalid_credentials' }, { status: 401 });
  return NextResponse.json({ ok: true });
}

import { NextResponse } from 'next/server';
import { SignJWT } from 'jose';
import { db } from '@/lib/db';

export async function POST(req: Request) {
  const { phone, code } = await req.json();
  const { data } = await db.from('otp_codes').select('id').eq('phone', phone).eq('code', code).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (!data) return NextResponse.json({ error: 'wrong code' }, { status: 401 });

  const token = await new SignJWT({ phone }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('30d').sign(new TextEncoder().encode(process.env.SESSION_SECRET));
  const res = NextResponse.json({ ok: true });
  res.cookies.set('session', token, { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 60 * 60 * 24 * 30 });
  return res;
}

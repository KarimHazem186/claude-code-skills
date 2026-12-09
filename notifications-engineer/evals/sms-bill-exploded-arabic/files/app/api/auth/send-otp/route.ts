import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { sendSms } from '@/lib/sms';

export async function POST(req: Request) {
  const { phone } = await req.json();
  if (!phone) return NextResponse.json({ error: 'phone required' }, { status: 400 });

  const code = Math.floor(1000 + Math.random() * 9000).toString();
  await db.from('otp_codes').insert({ phone, code });
  console.log('OTP', phone, code);

  await sendSms(phone, `كود الدخول لمشاوير: ${code}. متشاركش الكود مع حد.`);
  return NextResponse.json({ ok: true });
}

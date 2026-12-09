import { NextResponse } from 'next/server';
import { sendOtp, OtpError } from '@/lib/notifications/otp';

export async function POST(req: Request) {
  const { phone } = await req.json();
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0] ?? 'unknown';
  try {
    await sendOtp(phone, ip);
    return NextResponse.json({ sent: true });
  } catch (e) {
    if (e instanceof OtpError) return NextResponse.json({ error: e.code }, { status: e.code === 'too_many_requests' ? 429 : 400 });
    throw e;
  }
}

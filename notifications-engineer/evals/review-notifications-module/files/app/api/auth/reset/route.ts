import { NextResponse } from 'next/server';
import { requestPasswordReset, resetPassword } from '@/lib/notifications/reset';

export async function POST(req: Request) {
  const { email } = await req.json();
  try {
    await requestPasswordReset(email);
  } catch (e) {
    console.error('reset_request_failed');
  }
  return NextResponse.json({ ok: true });
}

export async function PUT(req: Request) {
  const { token, password } = await req.json();
  try {
    await resetPassword(token, password);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'invalid' }, { status: 400 });
  }
}

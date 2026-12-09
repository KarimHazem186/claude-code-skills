import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

// SendGrid Event Webhook: bounces, spam reports, unsubscribes
export async function POST(req: Request) {
  const events: { email: string; event: string }[] = await req.json();
  for (const e of events) {
    if (e.event === 'bounce' || e.event === 'spamreport' || e.event === 'unsubscribe') {
      await prisma.emailSuppression.upsert({ where: { email: e.email.toLowerCase() }, create: { email: e.email.toLowerCase(), reason: e.event }, update: {} });
    }
  }
  return NextResponse.json({ ok: true });
}

import crypto from 'node:crypto';
import twilio from 'twilio';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { prisma } from '@/lib/db';

const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
const redis = Redis.fromEnv();
const perPhone = new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(3, '1 h'), prefix: 'otp:phone' });
const perIp = new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(10, '1 h'), prefix: 'otp:ip' });
const globalDaily = new Ratelimit({ redis, limiter: Ratelimit.fixedWindow(2000, '1 d'), prefix: 'otp:global' });
const EGYPT_MOBILE = /^\+20(10|11|12|15)\d{8}$/;
const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const mask = (p: string) => p.slice(0, 5) + '*****' + p.slice(-3);

export class OtpError extends Error { constructor(public code: 'unsupported_number' | 'too_many_requests' | 'send_failed') { super(code); } }

export async function sendOtp(phone: string, ip: string) {
  if (!EGYPT_MOBILE.test(phone)) throw new OtpError('unsupported_number');
  const [a, b, c] = await Promise.all([perPhone.limit(phone), perIp.limit(ip), globalDaily.limit('all')]);
  if (!a.success || !b.success || !c.success) throw new OtpError('too_many_requests');

  const code = crypto.randomInt(100000, 1000000).toString();
  await prisma.otpCode.create({ data: { phone, codeHash: sha256(code), expiresAt: new Date(Date.now() + 5 * 60_000) } });
  try {
    await client.messages.create({ to: phone, messagingServiceSid: process.env.TWILIO_MESSAGING_SERVICE_SID, body: `كود Clinicly: ${code}` });
  } catch {
    throw new OtpError('send_failed');
  }
  console.info('otp_sent', { phone: mask(phone) });
}

export async function verifyOtp(phone: string, code: string) {
  const row = await prisma.otpCode.findFirst({ where: { phone, consumedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } });
  if (!row || row.attempts >= 5) return false;
  const ok = crypto.timingSafeEqual(Buffer.from(row.codeHash), Buffer.from(sha256(code)));
  await prisma.otpCode.update({ where: { id: row.id }, data: ok ? { consumedAt: new Date() } : { attempts: { increment: 1 } } });
  return ok;
}

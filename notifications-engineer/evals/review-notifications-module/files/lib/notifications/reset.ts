import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/db';
import { sendEmail } from './mailer';

export async function requestPasswordReset(email: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return;
  const token = crypto.randomBytes(32).toString('hex');
  await prisma.passwordReset.create({ data: { userId: user.id, token } });
  const link = `${process.env.NEXT_PUBLIC_SITE_URL}/reset?token=${token}`;
  await sendEmail({ to: email, subject: 'تغيير كلمة السر', html: `<a href="${link}">غيّر كلمة السر</a>`, text: link });
}

export async function resetPassword(token: string, newPassword: string) {
  const row = await prisma.passwordReset.findUnique({ where: { token } });
  if (!row) throw new Error('invalid token');
  await prisma.user.update({ where: { id: row.userId }, data: { passwordHash: await bcrypt.hash(newPassword, 12) } });
}

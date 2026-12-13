import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const db = new PrismaClient();

export async function signUp(email: string, password: string, displayName: string) {
  const passwordHash = await bcrypt.hash(password, 12);
  return db.user.create({ data: { email, passwordHash, displayName } });
}

export async function verify(email: string, password: string) {
  const user = await db.user.findUnique({ where: { email } });
  return user && (await bcrypt.compare(password, user.passwordHash)) ? user : null;
}

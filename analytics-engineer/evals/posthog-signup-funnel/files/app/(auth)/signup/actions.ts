'use server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { createSession } from '@/lib/auth';

const Signup = z.object({ name: z.string().min(2), email: z.string().email(), phone: z.string().optional(), password: z.string().min(8) });

export async function signup(_: unknown, formData: FormData) {
  const parsed = Signup.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: 'invalid' };
  const { name, email, phone, password } = parsed.data;
  const exists = await db.user.findUnique({ where: { email } });
  if (exists) return { error: 'email_taken' };
  const user = await db.user.create({ data: { name, email, phone, passwordHash: await bcrypt.hash(password, 10) } });
  await createSession(user.id);
  redirect('/design');
}

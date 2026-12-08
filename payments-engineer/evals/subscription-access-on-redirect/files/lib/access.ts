import type { User } from '@prisma/client';
export const isPro = (user: User) => user.plan === 'pro';

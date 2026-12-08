import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

export async function getProduct(slug: string) {
  return prisma.product.findUnique({ where: { slug }, include: { variants: true, category: true } });
}

export async function getPublishedSlugs() {
  return prisma.product.findMany({ where: { published: true }, select: { slug: true, updatedAt: true } });
}

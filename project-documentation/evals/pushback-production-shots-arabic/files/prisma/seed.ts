// Sample data for local development. Fictional customers only.
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  await prisma.product.createMany({ data: [
    { name: 'عطر تجريبي 1', pricePiasters: 85000, stock: 12 },
    { name: 'عطر تجريبي 2', pricePiasters: 120000, stock: 5 },
  ] });
  await prisma.customer.createMany({ data: [
    { name: 'عميل تجريبي 1', phone: '+201000000011', address: 'شارع تجريبي 1، القاهرة' },
    { name: 'عميل تجريبي 2', phone: '+201000000012', address: 'شارع تجريبي 2، الجيزة' },
  ] });
}
main().finally(() => prisma.$disconnect());

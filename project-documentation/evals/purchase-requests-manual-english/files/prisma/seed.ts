// Demo data for development and documentation. Fictional names only.
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  const pw = process.env.SEED_PASSWORD!;
  await prisma.department.createMany({ data: [{ name: 'Warehouse' }, { name: 'Sales' }] });
  await prisma.vendor.createMany({ data: [{ name: 'Sample Vendor One' }, { name: 'Sample Vendor Two' }] });
  for (const [email, role] of [
    ['requester@corp.example.com', 'REQUESTER'],
    ['manager@corp.example.com', 'DEPT_MANAGER'],
    ['purchasing@corp.example.com', 'PURCHASING'],
  ] as const) {
    await prisma.user.create({ data: { email, role, name: `Demo ${role.toLowerCase()}`, password: pw } });
  }
}
main().finally(() => prisma.$disconnect());

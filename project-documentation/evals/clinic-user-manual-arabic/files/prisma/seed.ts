// Demo data for development and documentation screenshots. Never run against production.
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
const prisma = new PrismaClient();

async function main() {
  for (const role of ['ADMIN', 'RECEPTION', 'DOCTOR'] as const) {
    const email = process.env[`SEED_${role}_EMAIL`]!;
    const password = process.env[`SEED_${role}_PASSWORD`]!;
    await prisma.user.upsert({ where: { email }, update: {}, create: { email, role, passwordHash: await bcrypt.hash(password, 10) } });
  }
  await prisma.doctor.createMany({ data: [
    { name: 'د. طبيب تجريبي 1', specialty: 'باطنة' },
    { name: 'د. طبيب تجريبي 2', specialty: 'أطفال' },
  ] });
  await prisma.patient.createMany({ data: [
    { name: 'مريض تجريبي 1', phone: '+201000000001' },
    { name: 'مريض تجريبي 2', phone: '+201000000002' },
    { name: 'مريض تجريبي 3', phone: '+201000000003' },
  ] });
}
main().finally(() => prisma.$disconnect());

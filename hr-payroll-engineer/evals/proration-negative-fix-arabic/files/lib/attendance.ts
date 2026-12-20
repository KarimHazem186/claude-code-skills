import { prisma } from './db';

// number of days the employee came to work in the month (days with at least one punch)
export async function daysWorked(employeeId: number, year: number, month: number): Promise<number> {
  const from = new Date(Date.UTC(year, month - 1, 1));
  const to = new Date(Date.UTC(year, month, 1));
  const punches = await prisma.punch.findMany({ where: { employeeId, punchedAt: { gte: from, lt: to } }, select: { punchedAt: true } });
  return new Set(punches.map((p) => p.punchedAt.toISOString().slice(0, 10))).size;
}

export async function unpaidAbsenceDays(employeeId: number, year: number, month: number): Promise<number> {
  const from = new Date(Date.UTC(year, month - 1, 1));
  const to = new Date(Date.UTC(year, month, 1));
  return prisma.absence.count({ where: { employeeId, unpaid: true, date: { gte: from, lt: to } } });
}

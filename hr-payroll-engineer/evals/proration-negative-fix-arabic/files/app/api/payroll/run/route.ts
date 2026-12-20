import { z } from 'zod';
import { prisma } from '../../../../lib/db';
import { daysWorked, unpaidAbsenceDays } from '../../../../lib/attendance';
import { grossPay, netPay } from '../../../../lib/payroll';

const Body = z.object({ period: z.string().regex(/^\d{4}-\d{2}$/) });

// HR runs payroll for a month
export async function POST(req: Request) {
  const { period } = Body.parse(await req.json());
  const [year, month] = period.split('-').map(Number);
  const run = await prisma.payrollRun.upsert({ where: { period }, update: {}, create: { period } });
  await prisma.payslip.deleteMany({ where: { runId: run.id } });
  const employees = await prisma.employee.findMany({ include: { loans: true } });
  for (const e of employees) {
    const worked = await daysWorked(e.id, year, month);
    const absent = await unpaidAbsenceDays(e.id, year, month);
    const gross = grossPay(e, year, month, worked, absent);
    const loan = e.loans.reduce((s, l) => s + l.monthlyInstallmentPiasters, 0);
    const net = netPay(gross, loan, 0);
    await prisma.payslip.create({ data: { runId: run.id, employeeId: e.id, grossPiasters: gross, deductionsPiasters: loan, netPiasters: net } });
  }
  return Response.json({ runId: run.id, employees: employees.length });
}

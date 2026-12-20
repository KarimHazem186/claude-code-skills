import { prisma } from '../../../../../lib/db';
import { requireRole } from '../../../../../lib/auth';
import { calculatePayslip } from '../../../../../lib/payroll';

// HR re-runs the numbers after fixing attendance or a salary
export async function POST(_req: Request, { params }: { params: { runId: string } }) {
  await requireRole('hr', 'owner');
  const runId = Number(params.runId);
  const slips = await prisma.payslip.findMany({ where: { runId }, include: { employee: true } });
  for (const s of slips) {
    const r = calculatePayslip(s.employee.salary, s.daysWorked, s.bonus);
    await prisma.payslip.update({ where: { id: s.id }, data: { gross: r.gross, tax: r.tax, net: r.net } });
  }
  return Response.json({ updated: slips.length });
}

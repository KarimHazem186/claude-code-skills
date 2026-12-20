import { prisma } from '../../../../lib/db';
import { requireUser } from '../../../../lib/auth';

// an employee sees only their own payslips
export async function GET() {
  const user = await requireUser();
  if (!user.employeeId) return Response.json([]);
  const slips = await prisma.payslip.findMany({
    where: { employeeId: user.employeeId },
    select: { id: true, gross: true, tax: true, net: true, run: { select: { period: true } } },
    orderBy: { id: 'desc' },
  });
  return Response.json(slips);
}

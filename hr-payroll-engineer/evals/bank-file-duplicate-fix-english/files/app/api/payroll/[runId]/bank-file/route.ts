import { prisma } from '../../../../../lib/db';
import { requireRole } from '../../../../../lib/auth';
import { buildBankCsv } from '../../../../../lib/bankfile';

// "Download bank file" and "Regenerate" buttons both call this
export async function GET(req: Request, { params }: { params: { runId: string } }) {
  const user = await requireRole('payroll', 'finance', 'owner');
  const runId = Number(params.runId);
  const run = await prisma.payrollRun.findUniqueOrThrow({ where: { id: runId } });
  if (run.status === 'draft') return Response.json({ error: 'approve the run first' }, { status: 409 });
  const slips = await prisma.payslip.findMany({
    where: { runId, payoutMethod: 'bank', netPiasters: { gt: 0 } },
    include: { employee: true },
  });
  const valueDate = new URL(req.url).searchParams.get('valueDate') ?? new Date().toISOString().slice(0, 10);
  const csv = buildBankCsv(slips.map((s) => ({ code: s.employee.code, name: s.employee.name, ibanEnc: s.employee.ibanEnc, netPiasters: s.netPiasters })), valueDate);
  await prisma.downloadLog.create({ data: { runId, userId: user.id } });
  return new Response(csv, { headers: { 'content-type': 'text/csv', 'content-disposition': `attachment; filename="salaries-${run.period}-${Date.now()}.csv"` } });
}

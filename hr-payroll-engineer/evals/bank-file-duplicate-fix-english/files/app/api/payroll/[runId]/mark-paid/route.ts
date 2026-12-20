import { prisma } from '../../../../../lib/db';
import { requireRole } from '../../../../../lib/auth';

export async function POST(_req: Request, { params }: { params: { runId: string } }) {
  await requireRole('finance', 'owner');
  const run = await prisma.payrollRun.update({ where: { id: Number(params.runId) }, data: { status: 'paid' } });
  return Response.json(run);
}

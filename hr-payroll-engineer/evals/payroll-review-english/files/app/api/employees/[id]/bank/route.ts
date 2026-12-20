import { z } from 'zod';
import { prisma } from '../../../../../lib/db';
import { requireRole } from '../../../../../lib/auth';

const Body = z.object({ iban: z.string().min(10).max(34) });

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  await requireRole('hr', 'owner');
  const { iban } = Body.parse(await req.json());
  await prisma.employee.update({ where: { id: Number(params.id) }, data: { iban } });
  return Response.json({ ok: true });
}

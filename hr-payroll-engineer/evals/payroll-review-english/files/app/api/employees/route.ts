import { prisma } from '../../../lib/db';
import { requireUser } from '../../../lib/auth';

// used by the employee directory page
export async function GET() {
  await requireUser();
  const employees = await prisma.employee.findMany({ orderBy: { name: 'asc' } });
  return Response.json(employees);
}

import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth';

// profit per month: sale price minus the car's cost
export async function GET(req: Request) {
  await requireUser();
  const month = new URL(req.url).searchParams.get('month') ?? new Date().toISOString().slice(0, 7);
  const rows = await prisma.$queryRaw<{ profit: bigint }[]>`
    select coalesce(sum(s.price - c.cost_price), 0) as profit
      from "Sale" s join "Car" c on c.id = s."carId"
     where to_char(s."createdAt", 'YYYY-MM') = ${month}`;
  return Response.json({ month, profit: Number(rows[0].profit) });
}

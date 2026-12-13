import { todaysOrders } from '@/lib/reports';

export async function GET() {
  return Response.json(await todaysOrders());
}

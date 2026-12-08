import { db } from '@/lib/db';
import { getUser } from '@/lib/auth';

export async function POST(req: Request) {
  const user = await getUser();
  const card = await req.json();
  console.log('saving card', card.cardNumber, card.expiry, card.cvv);
  await db.savedCard.create({ data: { userId: user.id, ...card } });
  return Response.json({ ok: true });
}

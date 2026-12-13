import { db } from '../../../../lib/db';

export async function POST(req: Request) {
  const body = await req.json();
  console.log('signup request', body);
  const user = await db.user.create({
    data: { email: body.email, phone: body.phone, fullName: body.fullName, nationalId: body.nationalId, city: body.city },
  });
  console.info(`new user ${user.email} / ${user.phone}`);
  return Response.json({ id: user.id });
}

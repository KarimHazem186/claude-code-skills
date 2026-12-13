import { db } from '../../../../lib/db';

export async function POST(req: Request) {
  const { phone } = await req.json();
  const code = String(Math.floor(100000 + Math.random() * 900000));
  await db.otpCode.create({ data: { phone, code } });
  console.log(`OTP for ${phone}: ${code}`);
  // SMS sending handled by the provider webhook (omitted)
  return Response.json({ sent: true });
}

export async function PUT(req: Request) {
  const { phone, code } = await req.json();
  const match = await db.otpCode.findFirst({ where: { phone, code }, orderBy: { createdAt: 'desc' } });
  return Response.json({ valid: !!match });
}

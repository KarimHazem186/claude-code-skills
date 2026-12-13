import { Resend } from 'resend';
import { db } from '../../../../lib/db';
import { getSessionUser } from '../../../../lib/session';

const resend = new Resend(process.env.RESEND_API_KEY);

// Deletes the signed-in user's own account after re-confirming with a fresh OTP sent to their phone.
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return new Response('Unauthorized', { status: 401 });
  const { otp } = await req.json();
  const fresh = await db.otpCode.findFirst({
    where: { phone: user.phone, code: String(otp), createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) } },
  });
  if (!fresh) return Response.json({ error: 'confirmation_required' }, { status: 400 });

  await db.$transaction([
    db.payment.updateMany({ where: { userId: user.id }, data: { payerName: null, payerEmail: null } }), // kept for accounting, anonymized
    db.enrollment.deleteMany({ where: { userId: user.id } }),
    db.otpCode.deleteMany({ where: { phone: user.phone } }),
    db.user.delete({ where: { id: user.id } }), // payments.userId -> SET NULL
  ]);

  await resend.contacts.remove({ audienceId: process.env.RESEND_AUDIENCE_ID!, email: user.email }); // newsletter contact
  return Response.json({ deleted: true });
}

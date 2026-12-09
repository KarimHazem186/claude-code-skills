import { Resend } from 'resend';

const resend = new Resend(process.env.RESEND_API_KEY);

export async function sendOrderEmail(order: { id: string; email: string; customerName: string; totalPiasters: number }) {
  const { error } = await resend.emails.send({
    from: process.env.EMAIL_FROM!,
    to: order.email,
    subject: `Order ${order.id} confirmed`,
    html: `<p>Hi ${order.customerName},</p><p>Your order ${order.id} is confirmed. Total: ${(order.totalPiasters / 100).toFixed(2)} EGP</p>`,
  });
  if (error) throw new Error(error.message);
}

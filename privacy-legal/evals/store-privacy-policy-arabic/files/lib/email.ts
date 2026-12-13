import { Resend } from 'resend';

const resend = new Resend(process.env.RESEND_API_KEY);

export async function sendOrderConfirmation(to: string, orderId: number, totalEgp: string) {
  await resend.emails.send({
    from: 'Warda <orders@example.com>',
    to,
    subject: `تأكيد طلبك رقم ${orderId}`,
    html: `<p>شكراً لطلبك! الإجمالي ${totalEgp} جنيه.</p>`,
  });
}

import { Resend } from 'resend';
import { logBilling } from './logger';

const resend = new Resend(process.env.RESEND_API_KEY);

export async function sendReceipt(p: { paymentId: string; userId: string; email: string; amountPiastres: number }) {
  await resend.emails.send({ from: 'Tadreeb <billing@example.com>', to: p.email, subject: 'Your receipt', html: `<p>Paid ${(p.amountPiastres / 100).toFixed(2)} EGP</p>` });
  logBilling('receipt_sent', p);
}

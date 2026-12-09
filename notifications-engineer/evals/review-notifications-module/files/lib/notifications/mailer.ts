import 'server-only';
import sgMail from '@sendgrid/mail';

sgMail.setApiKey(process.env.SENDGRID_API_KEY!);

export async function sendEmail(opts: { to: string; subject: string; html: string; text: string; headers?: Record<string, string> }) {
  await sgMail.send({ from: process.env.EMAIL_FROM!, ...opts });
}

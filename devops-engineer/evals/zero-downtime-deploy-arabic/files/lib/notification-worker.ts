import nodemailer from 'nodemailer';
import { prisma } from './db';

const mailer = nodemailer.createTransport(process.env.SMTP_URL);

// Every 30 seconds: email customers whose order status changed, then mark them as notified.
export function startNotificationWorker() {
  setInterval(async () => {
    const pending = await prisma.order.findMany({ where: { notified: false }, take: 50 });
    for (const order of pending) {
      await mailer.sendMail({ to: order.email, subject: `Order #${order.id}: ${order.status}`, text: 'Thanks for shopping with us.' });
      await prisma.order.update({ where: { id: order.id }, data: { notified: true } });
    }
  }, 30_000);
}

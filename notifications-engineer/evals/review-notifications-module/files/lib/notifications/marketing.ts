import { prisma } from '@/lib/db';
import { sendEmail } from './mailer';
import { offersHtml } from './templates';

// Runs every Sunday from a cron job.
export async function sendWeeklyOffers() {
  const offers = await prisma.offer.findMany({ where: { active: true } });
  const patients = await prisma.patient.findMany({ where: { marketingOptIn: true }, select: { email: true } });
  for (const p of patients) {
    await sendEmail({
      to: p.email,
      subject: 'عروض الأسبوع من Clinicly',
      html: offersHtml(offers),
      text: offers.map((o) => `${o.title}: ${o.percent}%`).join('\n'),
    });
  }
}

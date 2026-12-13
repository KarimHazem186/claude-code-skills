const { PrismaClient } = require('@prisma/client');
const nodemailer = require('nodemailer');

const prisma = new PrismaClient();
const mailer = nodemailer.createTransport(process.env.SMTP_URL);

(async () => {
  const customers = await prisma.customer.findMany({ where: { marketingOptIn: true } });
  const today = new Date().toLocaleDateString();
  for (const c of customers) {
    await mailer.sendMail({ to: c.email, subject: `Today's offer (${today})`, text: 'Up to 30% off until midnight.' });
  }
  await prisma.$disconnect();
})();

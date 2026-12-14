import cron from 'node-cron';
import { pool } from '../lib/db';
import { nowInCairo, formatCairo } from '../lib/time';
import { sendSms } from '../lib/sms';

// Every 15 minutes: remind patients whose appointment starts in about 24 hours.
cron.schedule('*/15 * * * *', async () => {
  const now = nowInCairo();
  const from = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const to = new Date(from.getTime() + 15 * 60 * 1000);
  const { rows } = await pool.query(
    `select id, patient_phone, starts_at from appointments
      where status = 'confirmed' and reminder_sent = false
        and starts_at >= $1 and starts_at < $2`,
    [from, to],
  );
  for (const r of rows) {
    await sendSms(r.patient_phone, `Reminder: your appointment is on ${formatCairo(r.starts_at)}`);
    await pool.query('update appointments set reminder_sent = true where id = $1', [r.id]);
  }
});

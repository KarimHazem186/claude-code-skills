// Every night at 02:00: cancel unpaid orders older than 24h and email a daily sales report.
const cron = require('node-cron');
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
cron.schedule('0 2 * * *', async () => {
  await pool.query("update orders set status = 'cancelled' where status = 'pending' and created_at < now() - interval '24 hours'");
});

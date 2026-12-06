const express = require('express')
const mysql = require('mysql2/promise')
const router = express.Router()

router.get('/tickets', async (req, res) => {
  const conn = await mysql.createConnection(process.env.DATABASE_URL)
  const { status = 'open', q = '', page = 1 } = req.query
  const offset = (Number(page) - 1) * 50

  const [[{ total }]] = await conn.query('select count(*) as total from tickets where status = ?', [status])
  let sql = 'select * from tickets where status = ?'
  const params = [status]
  if (q) { sql += ' and subject like ?'; params.push(`%${q}%`) }
  sql += ' order by created_at desc limit 50 offset ' + offset
  const [tickets] = await conn.query(sql, params)

  for (const t of tickets) {
    const [[customer]] = await conn.query('select * from customers where id = ?', [t.customer_id])
    t.customer = customer
  }
  res.json({ tickets, total })
})

module.exports = router

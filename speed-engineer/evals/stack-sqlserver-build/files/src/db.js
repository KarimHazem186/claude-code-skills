const sql = require('mssql')

let poolPromise
function getPool() {
  if (!poolPromise) poolPromise = sql.connect(process.env.MSSQL_CONNECTION_STRING)
  return poolPromise
}

module.exports = { sql, getPool }

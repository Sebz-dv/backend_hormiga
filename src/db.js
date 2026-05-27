import mysql from 'mysql2/promise'
import dotenv from 'dotenv'

dotenv.config()

const databaseName = process.env.DB_NAME || 'expense_tracker'

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: databaseName,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
})

export default pool

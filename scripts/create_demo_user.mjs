import dotenv from 'dotenv'
import mysql from 'mysql2/promise'
import bcrypt from 'bcryptjs'

dotenv.config()

const dbName = process.env.DB_NAME || 'expense_tracker'
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: dbName,
})

const email = 'carolina.ramirez.demo@hormiga.local'
const plainPassword = 'HormigaDemo2026!'
const copRate = 4000

const toUsd = (cop) => Number((cop / copRate).toFixed(2))

const month = new Date().toISOString().slice(0, 7)
const today = new Date().toISOString().slice(0, 10)
const salaryCop = 5200000

const conn = await pool.getConnection()

try {
  await conn.beginTransaction()

  const [existing] = await conn.query('SELECT id FROM users WHERE email = ? LIMIT 1', [email])
  if (existing.length > 0) {
    await conn.query('DELETE FROM users WHERE id = ?', [existing[0].id])
  }

  const passwordHash = await bcrypt.hash(plainPassword, 10)

  const [userResult] = await conn.query(
    `
    INSERT INTO users (
      name,
      last_name,
      email,
      profession,
      monthly_income,
      economy_mode_strategy,
      economy_mode_manual_level,
      role,
      status,
      password_hash
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      'Carolina',
      'Ramirez',
      email,
      'Analista de datos',
      toUsd(salaryCop),
      'auto',
      null,
      'user',
      'active',
      passwordHash,
    ],
  )

  const userId = userResult.insertId

  const [card1] = await conn.query(
    `
    INSERT INTO credit_cards (
      user_id, alias, brand, holder_name, last4, billing_day, due_day, limit_amount, is_active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [userId, 'Visa Principal', 'Visa', 'Carolina Ramirez', '4821', 5, 25, toUsd(3000000), true],
  )

  const [card2] = await conn.query(
    `
    INSERT INTO credit_cards (
      user_id, alias, brand, holder_name, last4, billing_day, due_day, limit_amount, is_active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [userId, 'Master Viajes', 'Mastercard', 'Carolina Ramirez', '1794', 12, 2, toUsd(1800000), true],
  )

  const expenses = [
    ['Salario', salaryCop, 'Salario', 'income', today, 'Ingreso mensual principal', null],
    ['Netflix', 38900, 'Entretenimiento', 'expense', `${month}-03`, 'Plan mensual streaming', card1.insertId],
    ["McDonald's", 48000, 'Comida', 'expense', `${month}-05`, 'Cena rapida con amigos', card1.insertId],
    ['Amazon', 129000, 'Otros', 'expense', `${month}-08`, 'Compra de accesorios de oficina', card2.insertId],
    ['Steam', 74000, 'Entretenimiento', 'expense', `${month}-10`, 'Juego en oferta', card2.insertId],
    ['Transporte diario', 210000, 'Transporte', 'expense', `${month}-12`, 'Gasolina y peajes', null],
    ['Servicios hogar', 310000, 'Servicios', 'expense', `${month}-14`, 'Internet y energia', null],
    ['Mercado quincenal', 420000, 'Comida', 'expense', `${month}-16`, 'Supermercado', card1.insertId],
    ['Freelance PowerBI', 780000, 'Freelance', 'income', `${month}-18`, 'Proyecto dashboard cliente retail', null],
    ['Farmacia', 93000, 'Salud', 'expense', `${month}-21`, 'Medicamentos y vitaminas', null],
  ]

  for (const [title, originalAmount, category, type, date, notes, paymentCardId] of expenses) {
    await conn.query(
      `
      INSERT INTO expenses (
        user_id,
        payment_card_id,
        title,
        amount,
        original_amount,
        original_currency,
        exchange_rate_to_usd,
        category,
        type,
        expense_date,
        notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [userId, paymentCardId, title, toUsd(originalAmount), originalAmount, 'COP', 1 / copRate, category, type, date, notes],
    )
  }

  const budgets = [
    ['Comida', 900000],
    ['Transporte', 450000],
    ['Entretenimiento', 300000],
    ['Servicios', 350000],
    ['Salud', 220000],
  ]

  for (const [category, limitCop] of budgets) {
    await conn.query(
      'INSERT INTO budgets (user_id, month, category, limit_amount) VALUES (?, ?, ?, ?)',
      [userId, month, category, toUsd(limitCop)],
    )
  }

  const [goalResult] = await conn.query(
    `
    INSERT INTO savings_goals (
      user_id,
      title,
      target_amount,
      current_amount,
      due_date,
      reminder_frequency_hours,
      reminder_enabled,
      status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [userId, 'Fondo de emergencia', toUsd(3000000), toUsd(900000), null, 24, true, 'active'],
  )

  const goalId = goalResult.insertId

  await conn.query(
    'INSERT INTO savings_contributions (goal_id, user_id, amount, contribution_date, note) VALUES (?, ?, ?, ?, ?)',
    [goalId, userId, toUsd(400000), `${month}-02`, 'Aporte inicial'],
  )

  await conn.query(
    'INSERT INTO savings_contributions (goal_id, user_id, amount, contribution_date, note) VALUES (?, ?, ?, ?, ?)',
    [goalId, userId, toUsd(500000), `${month}-17`, 'Aporte de mitad de mes'],
  )

  await conn.query(
    'INSERT INTO notifications (user_id, type, title, message, dedupe_key, is_read, metadata_json) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [
      userId,
      'system',
      'Bienvenida demo',
      'Tu cuenta demo en COP esta lista para explorar dashboards y presupuestos.',
      `demo:welcome:${month}`,
      false,
      JSON.stringify({ demo: true }),
    ],
  )

  await conn.commit()

  console.log('DEMO_USER_CREATED')
  console.log(`email=${email}`)
  console.log(`password=${plainPassword}`)
  console.log(`month=${month}`)
  console.log(`userId=${userId}`)
} catch (error) {
  await conn.rollback()
  console.error(error)
  process.exitCode = 1
} finally {
  conn.release()
  await pool.end()
}

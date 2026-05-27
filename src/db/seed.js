import bcrypt from 'bcryptjs'
import dotenv from 'dotenv'
import pool from '../db.js'

dotenv.config()

function getAdminConfig() {
  const password = process.env.ADMIN_PASSWORD?.trim()

  return {
    name: process.env.ADMIN_NAME || 'Administrador',
    email: (process.env.ADMIN_EMAIL || 'admin@expense.local').trim().toLowerCase(),
    password,
  }
}

export async function seedAdminUser() {
  const admin = getAdminConfig()

  if (!admin.password) {
    console.warn('ADMIN_PASSWORD no configurado; se omite la creacion del admin por defecto')
    return false
  }

  const [existingRows] = await pool.query('SELECT id FROM users WHERE email = ?', [admin.email])
  if (existingRows.length > 0) {
    return false
  }

  const passwordHash = await bcrypt.hash(admin.password, 10)

  await pool.query(
    'INSERT INTO users (name, last_name, email, profession, monthly_income, role, status, password_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [admin.name, 'Sistema', admin.email, 'Administrador', 0, 'admin', 'active', passwordHash],
  )

  console.log(`Usuario admin creado: ${admin.email}`)
  return true
}

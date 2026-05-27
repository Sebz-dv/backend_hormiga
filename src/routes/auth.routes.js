import { Router } from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import dotenv from 'dotenv'
import pool from '../db.js'
import { requireAuth } from '../middleware/auth.middleware.js'

dotenv.config()

const router = Router()
const CHANGE_PASSWORD_MAX_ATTEMPTS = Number(process.env.CHANGE_PASSWORD_MAX_ATTEMPTS) || 5
const CHANGE_PASSWORD_LOCK_MINUTES = Number(process.env.CHANGE_PASSWORD_LOCK_MINUTES) || 15

const COMMON_PASSWORDS = new Set([
  '12345678',
  '123456789',
  'password',
  'password123',
  'qwerty123',
  'admin123',
  'admin1234',
  'admin1234!',
  'letmein123',
  'welcome123',
  'abc12345',
  'iloveyou123',
  'changeme123',
  'secret123',
  'passw0rd',
])
const SUPPORTED_CURRENCIES = new Set(['USD', 'EUR', 'CLP', 'MXN', 'COP', 'PEN', 'ARS'])

function toSafeString(value) {
  return String(value || '').trim()
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

function parseMonthlyIncome(value) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) return null
  return parsed
}

function parseDailySpendLimit(value) {
  if (value == null || String(value).trim() === '') return null
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) return null
  return parsed
}

function parsePreferredCurrency(value) {
  const safeValue = toSafeString(value).toUpperCase()
  if (!safeValue) return null
  return SUPPORTED_CURRENCIES.has(safeValue) ? safeValue : null
}

function parseEconomyModeStrategy(value) {
  const safeValue = toSafeString(value).toLowerCase()
  if (['auto', 'off', 'manual'].includes(safeValue)) return safeValue
  return null
}

function parseEconomyModeManualLevel(value) {
  const safeValue = toSafeString(value).toLowerCase()
  if (!safeValue) return null
  if (['tight', 'critical'].includes(safeValue)) return safeValue
  return null
}

function parseEconomyModeCriticalThreshold(value) {
  if (value == null || String(value).trim() === '') return null
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return null
  const normalized = Math.round(parsed)
  if (normalized < 55 || normalized > 95) return null
  return normalized
}

function evaluatePasswordRules(password) {
  const safePassword = String(password || '')
  const rules = {
    minLength: safePassword.length >= 8,
    maxLength: safePassword.length <= 72,
    hasUppercase: /[A-Z]/.test(safePassword),
    hasLowercase: /[a-z]/.test(safePassword),
    hasNumber: /\d/.test(safePassword),
    hasSymbol: /[^A-Za-z0-9]/.test(safePassword),
  }

  const isStrong =
    rules.minLength &&
    rules.maxLength &&
    rules.hasUppercase &&
    rules.hasLowercase &&
    rules.hasNumber &&
    rules.hasSymbol

  return { rules, isStrong }
}

function isCommonPassword(password) {
  const normalized = String(password || '').toLowerCase().trim()
  return COMMON_PASSWORDS.has(normalized)
}

function createToken(user) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    },
    process.env.JWT_SECRET || 'dev-secret-change-me',
    { expiresIn: '7d' },
  )
}

router.post('/auth/register', async (req, res) => {
  try {
    const { name, lastName, profession, monthlyIncome, dailySpendLimit, preferredCurrency, email, password } = req.body
    const safeName = toSafeString(name)
    const safeLastName = toSafeString(lastName)
    const safeProfession = toSafeString(profession)
    const safeMonthlyIncome = parseMonthlyIncome(monthlyIncome)
    const safeDailySpendLimit = parseDailySpendLimit(dailySpendLimit)
    const safePreferredCurrency = parsePreferredCurrency(preferredCurrency) || 'USD'
    const normalizedEmail = toSafeString(email).toLowerCase()
    const safePassword = toSafeString(password)

    if (!safeName || !safeLastName || !safeProfession || safeMonthlyIncome == null || safePreferredCurrency == null || !normalizedEmail || !safePassword) {
      return res.status(400).json({ message: 'Faltan campos requeridos' })
    }

    if (safeName.length < 2 || safeName.length > 80) {
      return res.status(400).json({ message: 'El nombre debe tener entre 2 y 80 caracteres' })
    }

    if (safeLastName.length < 2 || safeLastName.length > 80) {
      return res.status(400).json({ message: 'El apellido debe tener entre 2 y 80 caracteres' })
    }

    if (safeProfession.length < 2 || safeProfession.length > 120) {
      return res.status(400).json({ message: 'La profesion debe tener entre 2 y 120 caracteres' })
    }

    if (!isValidEmail(normalizedEmail)) {
      return res.status(400).json({ message: 'Correo invalido' })
    }

    const passwordStrength = evaluatePasswordRules(safePassword)
    if (!passwordStrength.isStrong) {
      return res.status(400).json({
        message: 'La clave debe incluir mayuscula, minuscula, numero y simbolo (8-72 caracteres)',
      })
    }

    if (isCommonPassword(safePassword)) {
      return res.status(400).json({
        message: 'La clave es demasiado comun. Elige una clave menos predecible.',
      })
    }

    const [existingRows] = await pool.query('SELECT id FROM users WHERE email = ?', [normalizedEmail])
    if (existingRows.length > 0) {
      return res.status(409).json({ message: 'El correo ya esta registrado' })
    }

    const passwordHash = await bcrypt.hash(safePassword, 10)

    const [result] = await pool.query(
      'INSERT INTO users (name, last_name, email, profession, monthly_income, daily_spend_limit, preferred_currency, role, password_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [safeName, safeLastName, normalizedEmail, safeProfession, safeMonthlyIncome, safeDailySpendLimit, safePreferredCurrency, 'user', passwordHash],
    )

    const user = {
      id: result.insertId,
      name: safeName,
      lastName: safeLastName,
      email: normalizedEmail,
      profession: safeProfession,
      monthlyIncome: safeMonthlyIncome,
      dailySpendLimit: safeDailySpendLimit,
      preferredCurrency: safePreferredCurrency,
      economyModeStrategy: 'auto',
      economyModeManualLevel: null,
      economyModeCriticalThreshold: 75,
      role: 'user',
      status: 'pending',
    }

    const token = createToken(user)

    return res.status(201).json({ token, user })
  } catch (error) {
    console.error('Error en POST /auth/register:', error)
    return res.status(500).json({ message: 'No se pudo registrar el usuario' })
  }
})

router.post('/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body
    const normalizedEmail = toSafeString(email).toLowerCase()
    const safePassword = toSafeString(password)

    if (!normalizedEmail || !safePassword) {
      return res.status(400).json({ message: 'Correo y clave son requeridos' })
    }

    if (!isValidEmail(normalizedEmail)) {
      return res.status(400).json({ message: 'Correo invalido' })
    }

    const [rows] = await pool.query(
      'SELECT id, name, last_name AS lastName, email, profession, monthly_income AS monthlyIncome, daily_spend_limit AS dailySpendLimit, preferred_currency AS preferredCurrency, economy_mode_strategy AS economyModeStrategy, economy_mode_manual_level AS economyModeManualLevel, economy_mode_critical_threshold AS economyModeCriticalThreshold, role, status, password_hash AS passwordHash FROM users WHERE email = ?',
      [normalizedEmail],
    )

    if (rows.length === 0) {
      return res.status(401).json({ message: 'Credenciales invalidas' })
    }

    const dbUser = rows[0]
    const passwordMatches = await bcrypt.compare(safePassword, dbUser.passwordHash)

    if (!passwordMatches) {
      return res.status(401).json({ message: 'Credenciales invalidas' })
    }

    if (dbUser.role !== 'admin' && dbUser.status !== 'active') {
      return res.status(403).json({ message: 'Tu usuario esta pendiente de validacion' })
    }

    const user = {
      id: dbUser.id,
      name: dbUser.name,
      lastName: dbUser.lastName,
      email: dbUser.email,
      profession: dbUser.profession,
      monthlyIncome: Number(dbUser.monthlyIncome || 0),
      dailySpendLimit: dbUser.dailySpendLimit == null ? null : Number(dbUser.dailySpendLimit),
      preferredCurrency: dbUser.preferredCurrency || 'USD',
      economyModeStrategy: dbUser.economyModeStrategy || 'auto',
      economyModeManualLevel: dbUser.economyModeManualLevel || null,
      economyModeCriticalThreshold: Number(dbUser.economyModeCriticalThreshold || 75),
      role: dbUser.role,
      status: dbUser.status,
    }

    const token = createToken(user)

    return res.json({ token, user })
  } catch (error) {
    console.error('Error en POST /auth/login:', error)
    return res.status(500).json({ message: 'No se pudo iniciar sesion' })
  }
})

router.get('/auth/me', requireAuth, async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, name, last_name AS lastName, email, profession, monthly_income AS monthlyIncome, daily_spend_limit AS dailySpendLimit, preferred_currency AS preferredCurrency, economy_mode_strategy AS economyModeStrategy, economy_mode_manual_level AS economyModeManualLevel, economy_mode_critical_threshold AS economyModeCriticalThreshold, role, status, created_at AS createdAt FROM users WHERE id = ?',
      [req.user.id],
    )

    if (rows.length === 0) {
      return res.status(404).json({ message: 'Usuario no encontrado' })
    }

    return res.json({ user: rows[0] })
  } catch (error) {
    console.error('Error en GET /auth/me:', error)
    return res.status(500).json({ message: 'No se pudo obtener la sesion' })
  }
})

router.put('/auth/me', requireAuth, async (req, res) => {
  try {
    const safeName = toSafeString(req.body?.name)
    const safeLastName = toSafeString(req.body?.lastName)
    const safeProfession = toSafeString(req.body?.profession)
    const safeMonthlyIncome = parseMonthlyIncome(req.body?.monthlyIncome)
    const safeDailySpendLimit = parseDailySpendLimit(req.body?.dailySpendLimit)
    const safePreferredCurrency =
      req.body?.preferredCurrency == null
        ? null
        : parsePreferredCurrency(req.body?.preferredCurrency)
    const safeEconomyModeStrategy = parseEconomyModeStrategy(req.body?.economyModeStrategy)
    const safeEconomyModeManualLevel = parseEconomyModeManualLevel(req.body?.economyModeManualLevel)
    const safeEconomyModeCriticalThreshold = parseEconomyModeCriticalThreshold(req.body?.economyModeCriticalThreshold)

    if (!safeName || safeName.length < 2 || safeName.length > 80) {
      return res.status(400).json({ message: 'El nombre debe tener entre 2 y 80 caracteres' })
    }

    if (!safeLastName || safeLastName.length < 2 || safeLastName.length > 80) {
      return res.status(400).json({ message: 'El apellido debe tener entre 2 y 80 caracteres' })
    }

    if (!safeProfession || safeProfession.length < 2 || safeProfession.length > 120) {
      return res.status(400).json({ message: 'La profesion debe tener entre 2 y 120 caracteres' })
    }

    if (safeMonthlyIncome == null) {
      return res.status(400).json({ message: 'El salario mensual es invalido' })
    }

    if (req.body?.dailySpendLimit != null && safeDailySpendLimit == null) {
      return res.status(400).json({ message: 'El tope diario es invalido' })
    }

    if (req.body?.preferredCurrency != null && safePreferredCurrency == null) {
      return res.status(400).json({ message: 'La moneda preferida es invalida' })
    }

    if (safeEconomyModeStrategy == null) {
      return res.status(400).json({ message: 'La estrategia del modo economico es invalida' })
    }

    if (safeEconomyModeStrategy === 'manual' && safeEconomyModeManualLevel == null) {
      return res.status(400).json({ message: 'Debes definir un nivel manual para el modo economico' })
    }

    if (req.body?.economyModeCriticalThreshold != null && safeEconomyModeCriticalThreshold == null) {
      return res.status(400).json({ message: 'El umbral critico del modo economico es invalido (55-95)' })
    }

    const manualLevelToSave = safeEconomyModeStrategy === 'manual' ? safeEconomyModeManualLevel : null
    const criticalThresholdToSave = safeEconomyModeCriticalThreshold ?? 75

    await pool.query(
      `
      UPDATE users
      SET name = ?,
          last_name = ?,
          profession = ?,
          monthly_income = ?,
          daily_spend_limit = ?,
          preferred_currency = COALESCE(?, preferred_currency),
          economy_mode_strategy = ?,
          economy_mode_manual_level = ?,
          economy_mode_critical_threshold = ?
      WHERE id = ?
      `,
      [
        safeName,
        safeLastName,
        safeProfession,
        safeMonthlyIncome,
        safeDailySpendLimit,
        safePreferredCurrency,
        safeEconomyModeStrategy,
        manualLevelToSave,
        criticalThresholdToSave,
        req.user.id,
      ],
    )

    const [rows] = await pool.query(
      'SELECT id, name, last_name AS lastName, email, profession, monthly_income AS monthlyIncome, daily_spend_limit AS dailySpendLimit, preferred_currency AS preferredCurrency, economy_mode_strategy AS economyModeStrategy, economy_mode_manual_level AS economyModeManualLevel, economy_mode_critical_threshold AS economyModeCriticalThreshold, role, status, created_at AS createdAt FROM users WHERE id = ?',
      [req.user.id],
    )

    if (rows.length === 0) {
      return res.status(404).json({ message: 'Usuario no encontrado' })
    }

    return res.json({ user: rows[0] })
  } catch (error) {
    console.error('Error en PUT /auth/me:', error)
    return res.status(500).json({ message: 'No se pudo actualizar tu perfil' })
  }
})

router.put('/auth/change-password', requireAuth, async (req, res) => {
  try {
    const currentPassword = toSafeString(req.body?.currentPassword)
    const newPassword = toSafeString(req.body?.newPassword)
    const confirmPassword = toSafeString(req.body?.confirmPassword)

    if (!currentPassword || !newPassword || !confirmPassword) {
      return res.status(400).json({ message: 'Debes completar todos los campos de clave' })
    }

    const passwordStrength = evaluatePasswordRules(newPassword)
    if (!passwordStrength.isStrong) {
      return res.status(400).json({
        message: 'La nueva clave debe incluir mayuscula, minuscula, numero y simbolo (8-72 caracteres)',
      })
    }

    if (isCommonPassword(newPassword)) {
      return res.status(400).json({
        message: 'La nueva clave es demasiado comun. Elige una clave menos predecible.',
      })
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({ message: 'La confirmacion de la nueva clave no coincide' })
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({ message: 'La nueva clave debe ser distinta a la actual' })
    }

    const [rows] = await pool.query(
      `
      SELECT
        password_hash AS passwordHash,
        password_change_attempts AS passwordChangeAttempts,
        password_change_locked_until AS passwordChangeLockedUntil
      FROM users
      WHERE id = ?
      `,
      [req.user.id],
    )
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Usuario no encontrado' })
    }

    const userRow = rows[0]
    const now = new Date()
    const lockedUntil = userRow.passwordChangeLockedUntil ? new Date(userRow.passwordChangeLockedUntil) : null
    if (lockedUntil && lockedUntil > now) {
      const remainingMinutes = Math.ceil((lockedUntil.getTime() - now.getTime()) / (60 * 1000))
      return res.status(429).json({
        message: `Demasiados intentos fallidos. Intenta nuevamente en ${remainingMinutes} minuto(s).`,
      })
    }

    const passwordMatches = await bcrypt.compare(currentPassword, userRow.passwordHash)
    if (!passwordMatches) {
      const nextAttempts = Number(userRow.passwordChangeAttempts || 0) + 1
      if (nextAttempts >= CHANGE_PASSWORD_MAX_ATTEMPTS) {
        await pool.query(
          `
          UPDATE users
          SET password_change_attempts = 0,
              password_change_locked_until = DATE_ADD(NOW(), INTERVAL ? MINUTE)
          WHERE id = ?
          `,
          [CHANGE_PASSWORD_LOCK_MINUTES, req.user.id],
        )
        return res.status(429).json({
          message: `Superaste el limite de intentos. Tu cuenta queda bloqueada por ${CHANGE_PASSWORD_LOCK_MINUTES} minutos para cambio de clave.`,
        })
      }

      await pool.query(
        `
        UPDATE users
        SET password_change_attempts = ?,
            password_change_locked_until = NULL
        WHERE id = ?
        `,
        [nextAttempts, req.user.id],
      )

      return res.status(401).json({ message: 'La clave actual es incorrecta' })
    }

    const passwordHash = await bcrypt.hash(newPassword, 10)
    await pool.query(
      `
      UPDATE users
      SET password_hash = ?,
          password_change_attempts = 0,
          password_change_locked_until = NULL
      WHERE id = ?
      `,
      [passwordHash, req.user.id],
    )

    return res.json({ message: 'Clave actualizada correctamente' })
  } catch (error) {
    console.error('Error en PUT /auth/change-password:', error)
    return res.status(500).json({ message: 'No se pudo actualizar la clave' })
  }
})

export default router

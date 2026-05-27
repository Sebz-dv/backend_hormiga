import { Router } from 'express'
import pool from '../db.js'
import { requireAuth, requireActiveAccount } from '../middleware/auth.middleware.js'
import { PREDEFINED_CATEGORIES, isValidCategory } from '../constants/categories.js'

const router = Router()

function isValidMonth(month) {
  return /^\d{4}-\d{2}$/.test(String(month || ''))
}

function isValidExpenseDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))
}

function parsePositiveAmount(value) {
  const amount = Number(value)
  if (!Number.isFinite(amount) || amount <= 0) return null
  return amount
}

function parseOptionalPositiveId(value) {
  if (value === undefined || value === null || value === '') return null
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 1) return null
  return parsed
}

function sanitizeMovementPayload(payload) {
  const title = String(payload.title || '').trim()
  const category = String(payload.category || '').trim()
  const type = String(payload.type || '').trim()
  const expenseDate = String(payload.expenseDate || '').trim()
  const notesRaw = payload.notes == null ? '' : String(payload.notes)
  const notes = notesRaw.trim()
  const amount = parsePositiveAmount(payload.amount)
  const paymentCardId = parseOptionalPositiveId(payload.paymentCardId)
  const originalAmount = payload.originalAmount == null ? null : Number(payload.originalAmount)
  const originalCurrency = payload.originalCurrency == null ? '' : String(payload.originalCurrency).trim().toUpperCase()
  const exchangeRateToUsd = payload.exchangeRateToUsd == null ? null : Number(payload.exchangeRateToUsd)

  return {
    title,
    amount,
    category,
    type,
    expenseDate,
    notes,
    paymentCardId,
    originalAmount,
    originalCurrency,
    exchangeRateToUsd,
  }
}

async function validatePaymentCard({ paymentCardId, userId }) {
  if (!paymentCardId) return true

  const [rows] = await pool.query(
    'SELECT id FROM credit_cards WHERE id = ? AND user_id = ? AND is_active = TRUE',
    [paymentCardId, userId],
  )

  return rows.length > 0
}

router.get('/health', async (_, res) => {
  try {
    await pool.query('SELECT 1')
    res.json({ ok: true, message: 'API funcionando' })
  } catch (error) {
    console.error('Error en /health:', error)
    res.status(500).json({ ok: false, message: 'Error de conexion a MySQL' })
  }
})

router.use(requireAuth)
router.use(requireActiveAccount)

router.get('/categories', (_, res) => {
  res.json(PREDEFINED_CATEGORIES)
})

router.get('/expenses', async (req, res) => {
  try {
    const { month } = req.query
    if (month && !isValidMonth(month)) {
      return res.status(400).json({ message: 'Parametro month invalido. Usa formato YYYY-MM' })
    }

    let sql = 'SELECT id, payment_card_id AS paymentCardId, title, amount, original_amount AS originalAmount, original_currency AS originalCurrency, exchange_rate_to_usd AS exchangeRateToUsd, category, type, expense_date AS expenseDate, notes, created_at AS createdAt FROM expenses WHERE user_id = ?'
    const params = [req.user.id]

    if (month) {
      sql += ' AND DATE_FORMAT(expense_date, "%Y-%m") = ?'
      params.push(month)
    }

    sql += ' ORDER BY expense_date DESC, id DESC'

    const [rows] = await pool.query(sql, params)
    res.json(rows)
  } catch (error) {
    console.error('Error en GET /expenses:', error)
    res.status(500).json({ message: 'No se pudieron obtener los gastos' })
  }
})

router.get('/summary', async (req, res) => {
  try {
    const { month } = req.query
    if (month && !isValidMonth(month)) {
      return res.status(400).json({ message: 'Parametro month invalido. Usa formato YYYY-MM' })
    }

    let where = 'WHERE user_id = ?'
    const params = [req.user.id]

    if (month) {
      where += ' AND DATE_FORMAT(expense_date, "%Y-%m") = ?'
      params.push(month)
    }

    const [rows] = await pool.query(
      `
      SELECT
        COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS income,
        COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expense
      FROM expenses
      ${where}
      `,
      params,
    )

    const income = Number(rows[0].income || 0)
    const expense = Number(rows[0].expense || 0)

    res.json({
      income,
      expense,
      balance: income - expense,
    })
  } catch (error) {
    console.error('Error en GET /summary:', error)
    res.status(500).json({ message: 'No se pudo obtener el resumen' })
  }
})

router.post('/expenses', async (req, res) => {
  try {
    const { title, amount, category, type, expenseDate, notes, paymentCardId, originalAmount, originalCurrency, exchangeRateToUsd } = sanitizeMovementPayload(req.body)

    if (!title || !amount || !category || !type || !expenseDate) {
      return res.status(400).json({ message: 'Faltan campos requeridos' })
    }

    if (title.length > 120) {
      return res.status(400).json({ message: 'El titulo no puede superar 120 caracteres' })
    }

    if (!isValidExpenseDate(expenseDate)) {
      return res.status(400).json({ message: 'Fecha invalida. Usa formato YYYY-MM-DD' })
    }

    if (notes && notes.length > 500) {
      return res.status(400).json({ message: 'Las notas no pueden superar 500 caracteres' })
    }

    if (!['expense', 'income'].includes(type)) {
      return res.status(400).json({ message: 'Tipo invalido' })
    }

    if (type !== 'expense' && paymentCardId) {
      return res.status(400).json({ message: 'La tarjeta solo aplica para movimientos de gasto' })
    }

    if (!isValidCategory(category, type)) {
      return res.status(400).json({ message: 'Categoria invalida para el tipo seleccionado' })
    }

    if (originalAmount != null && (!Number.isFinite(originalAmount) || originalAmount <= 0)) {
      return res.status(400).json({ message: 'Monto original invalido' })
    }

    if (originalCurrency && !/^[A-Z]{3}$/.test(originalCurrency)) {
      return res.status(400).json({ message: 'Moneda original invalida' })
    }

    if (exchangeRateToUsd != null && (!Number.isFinite(exchangeRateToUsd) || exchangeRateToUsd <= 0)) {
      return res.status(400).json({ message: 'Tasa de cambio invalida' })
    }

    const hasValidCard = await validatePaymentCard({ paymentCardId, userId: req.user.id })
    if (!hasValidCard) {
      return res.status(400).json({ message: 'Tarjeta invalida o inactiva para este usuario' })
    }

    const [result] = await pool.query(
      `
      INSERT INTO expenses (user_id, payment_card_id, title, amount, original_amount, original_currency, exchange_rate_to_usd, category, type, expense_date, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [req.user.id, paymentCardId, title, amount, originalAmount, originalCurrency || null, exchangeRateToUsd, category, type, expenseDate, notes || null],
    )

    const [rows] = await pool.query(
      `
      SELECT id, payment_card_id AS paymentCardId, title, amount, original_amount AS originalAmount, original_currency AS originalCurrency, exchange_rate_to_usd AS exchangeRateToUsd, category, type, expense_date AS expenseDate, notes, created_at AS createdAt
      FROM expenses
      WHERE id = ? AND user_id = ?
      `,
      [result.insertId, req.user.id],
    )

    res.status(201).json(rows[0])
  } catch (error) {
    console.error('Error en POST /expenses:', error)
    res.status(500).json({ message: 'No se pudo crear el movimiento' })
  }
})

router.put('/expenses/:id', async (req, res) => {
  try {
    const id = Number(req.params.id)
    const { title, amount, category, type, expenseDate, notes, paymentCardId, originalAmount, originalCurrency, exchangeRateToUsd } = sanitizeMovementPayload(req.body)

    if (!id || !title || !amount || !category || !type || !expenseDate) {
      return res.status(400).json({ message: 'Datos invalidos' })
    }

    if (!Number.isInteger(id) || id < 1) {
      return res.status(400).json({ message: 'ID invalido' })
    }

    if (title.length > 120) {
      return res.status(400).json({ message: 'El titulo no puede superar 120 caracteres' })
    }

    if (!isValidExpenseDate(expenseDate)) {
      return res.status(400).json({ message: 'Fecha invalida. Usa formato YYYY-MM-DD' })
    }

    if (notes && notes.length > 500) {
      return res.status(400).json({ message: 'Las notas no pueden superar 500 caracteres' })
    }

    if (!['expense', 'income'].includes(type)) {
      return res.status(400).json({ message: 'Tipo invalido' })
    }

    if (type !== 'expense' && paymentCardId) {
      return res.status(400).json({ message: 'La tarjeta solo aplica para movimientos de gasto' })
    }

    if (!isValidCategory(category, type)) {
      return res.status(400).json({ message: 'Categoria invalida para el tipo seleccionado' })
    }

    if (originalAmount != null && (!Number.isFinite(originalAmount) || originalAmount <= 0)) {
      return res.status(400).json({ message: 'Monto original invalido' })
    }

    if (originalCurrency && !/^[A-Z]{3}$/.test(originalCurrency)) {
      return res.status(400).json({ message: 'Moneda original invalida' })
    }

    if (exchangeRateToUsd != null && (!Number.isFinite(exchangeRateToUsd) || exchangeRateToUsd <= 0)) {
      return res.status(400).json({ message: 'Tasa de cambio invalida' })
    }

    const hasValidCard = await validatePaymentCard({ paymentCardId, userId: req.user.id })
    if (!hasValidCard) {
      return res.status(400).json({ message: 'Tarjeta invalida o inactiva para este usuario' })
    }

    const [result] = await pool.query(
      `
      UPDATE expenses
      SET payment_card_id = ?, title = ?, amount = ?, original_amount = ?, original_currency = ?, exchange_rate_to_usd = ?, category = ?, type = ?, expense_date = ?, notes = ?
      WHERE id = ? AND user_id = ?
      `,
      [paymentCardId, title, amount, originalAmount, originalCurrency || null, exchangeRateToUsd, category, type, expenseDate, notes || null, id, req.user.id],
    )

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Movimiento no encontrado' })
    }

    const [rows] = await pool.query(
      `
      SELECT id, payment_card_id AS paymentCardId, title, amount, original_amount AS originalAmount, original_currency AS originalCurrency, exchange_rate_to_usd AS exchangeRateToUsd, category, type, expense_date AS expenseDate, notes, created_at AS createdAt
      FROM expenses
      WHERE id = ? AND user_id = ?
      `,
      [id, req.user.id],
    )

    res.json(rows[0])
  } catch (error) {
    console.error('Error en PUT /expenses/:id:', error)
    res.status(500).json({ message: 'No se pudo actualizar el movimiento' })
  }
})

router.delete('/expenses/:id', async (req, res) => {
  try {
    const id = Number(req.params.id)

    if (!Number.isInteger(id) || id < 1) {
      return res.status(400).json({ message: 'ID invalido' })
    }

    const [result] = await pool.query('DELETE FROM expenses WHERE id = ? AND user_id = ?', [id, req.user.id])

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Movimiento no encontrado' })
    }

    res.status(204).send()
  } catch (error) {
    console.error('Error en DELETE /expenses/:id:', error)
    res.status(500).json({ message: 'No se pudo eliminar el movimiento' })
  }
})

export default router

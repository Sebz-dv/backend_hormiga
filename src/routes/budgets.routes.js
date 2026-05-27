import { Router } from 'express'
import pool from '../db.js'
import { requireAuth, requireActiveAccount } from '../middleware/auth.middleware.js'
import { PREDEFINED_CATEGORIES } from '../constants/categories.js'

const router = Router()

function isValidMonth(value) {
  return /^\d{4}-\d{2}$/.test(String(value || ''))
}

function toSafeText(value) {
  return String(value || '').trim()
}

function parsePositiveAmount(value) {
  const amount = Number(value)
  if (!Number.isFinite(amount) || amount <= 0) return null
  return amount
}

const expenseCategories = PREDEFINED_CATEGORIES
  .filter((item) => item.type === 'expense')
  .map((item) => item.value)

async function createBudgetNotification({
  userId,
  month,
  category,
  level,
  usagePercent,
  spent,
  limitAmount,
}) {
  const title = level === 'danger'
    ? `Presupuesto excedido: ${category}`
    : `Alerta de presupuesto: ${category}`

  const message = level === 'danger'
    ? `Superaste tu limite mensual de ${limitAmount.toFixed(2)} en ${category}. Gasto actual: ${spent.toFixed(2)}.`
    : `Ya usaste ${usagePercent.toFixed(1)}% del limite de ${category}. Gasto actual: ${spent.toFixed(2)} de ${limitAmount.toFixed(2)}.`

  const dedupeKey = `budget:${month}:${category}:${level}`

  await pool.query(
    `
    INSERT INTO notifications (user_id, type, title, message, dedupe_key, metadata_json)
    VALUES (?, 'budget', ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)
    `,
    [
      userId,
      title,
      message,
      dedupeKey,
      JSON.stringify({ month, category, level, usagePercent, spent, limitAmount }),
    ],
  )
}

router.use(requireAuth)
router.use(requireActiveAccount)

router.get('/budgets', async (req, res) => {
  try {
    const month = toSafeText(req.query.month)
    if (!isValidMonth(month)) {
      return res.status(400).json({ message: 'Parametro month invalido. Usa formato YYYY-MM' })
    }

    const [budgetRows] = await pool.query(
      `
      SELECT id, month, category, limit_amount AS limitAmount, created_at AS createdAt, updated_at AS updatedAt
      FROM budgets
      WHERE user_id = ? AND month = ?
      ORDER BY category ASC
      `,
      [req.user.id, month],
    )

    const [spentRows] = await pool.query(
      `
      SELECT category, COALESCE(SUM(amount), 0) AS spent
      FROM expenses
      WHERE user_id = ?
        AND type = 'expense'
        AND DATE_FORMAT(expense_date, '%Y-%m') = ?
      GROUP BY category
      `,
      [req.user.id, month],
    )

    const spentByCategory = spentRows.reduce((acc, item) => {
      acc[item.category] = Number(item.spent || 0)
      return acc
    }, {})

    const items = budgetRows.map((row) => {
      const limitAmount = Number(row.limitAmount || 0)
      const spent = Number(spentByCategory[row.category] || 0)
      const usagePercent = limitAmount > 0 ? Number(((spent / limitAmount) * 100).toFixed(2)) : 0
      const remaining = Math.max(0, Number((limitAmount - spent).toFixed(2)))
      const level = usagePercent >= 100 ? 'danger' : usagePercent >= 80 ? 'warning' : 'ok'

      return {
        ...row,
        limitAmount,
        spent,
        usagePercent,
        remaining,
        level,
      }
    })

    for (const item of items) {
      if (item.level === 'warning' || item.level === 'danger') {
        await createBudgetNotification({
          userId: req.user.id,
          month,
          category: item.category,
          level: item.level,
          usagePercent: item.usagePercent,
          spent: item.spent,
          limitAmount: item.limitAmount,
        })
      }
    }

    return res.json({
      month,
      categories: expenseCategories,
      items,
    })
  } catch (error) {
    console.error('Error en GET /budgets:', error)
    return res.status(500).json({ message: 'No se pudieron obtener los presupuestos' })
  }
})

router.put('/budgets', async (req, res) => {
  try {
    const month = toSafeText(req.body.month)
    const category = toSafeText(req.body.category)
    const limitAmount = parsePositiveAmount(req.body.limitAmount)

    if (!isValidMonth(month) || !category || !limitAmount) {
      return res.status(400).json({ message: 'Datos invalidos para guardar presupuesto' })
    }

    if (!expenseCategories.includes(category)) {
      return res.status(400).json({ message: 'Categoria invalida para presupuesto' })
    }

    const [result] = await pool.query(
      `
      INSERT INTO budgets (user_id, month, category, limit_amount)
      VALUES (?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        limit_amount = VALUES(limit_amount),
        updated_at = CURRENT_TIMESTAMP,
        id = LAST_INSERT_ID(id)
      `,
      [req.user.id, month, category, limitAmount],
    )

    const [rows] = await pool.query(
      `
      SELECT id, month, category, limit_amount AS limitAmount, created_at AS createdAt, updated_at AS updatedAt
      FROM budgets
      WHERE id = ? AND user_id = ?
      `,
      [result.insertId, req.user.id],
    )

    return res.json({
      ...rows[0],
      limitAmount: Number(rows[0].limitAmount || 0),
    })
  } catch (error) {
    console.error('Error en PUT /budgets:', error)
    return res.status(500).json({ message: 'No se pudo guardar el presupuesto' })
  }
})

router.delete('/budgets/:id', async (req, res) => {
  try {
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id < 1) {
      return res.status(400).json({ message: 'ID de presupuesto invalido' })
    }

    const [result] = await pool.query('DELETE FROM budgets WHERE id = ? AND user_id = ?', [id, req.user.id])

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Presupuesto no encontrado' })
    }

    return res.status(204).send()
  } catch (error) {
    console.error('Error en DELETE /budgets/:id:', error)
    return res.status(500).json({ message: 'No se pudo eliminar el presupuesto' })
  }
})

export default router

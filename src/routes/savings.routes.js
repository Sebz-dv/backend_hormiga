import { Router } from 'express'
import pool from '../db.js'
import { requireAuth, requireActiveAccount } from '../middleware/auth.middleware.js'

const router = Router()

function parsePositiveAmount(value) {
  const amount = Number(value)
  if (!Number.isFinite(amount) || amount <= 0) return null
  return amount
}

function parseOptionalDate(value) {
  if (!value) return null
  const text = String(value).trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null
}

function parseFrequencyHours(value) {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 720) return null
  return parsed
}

function toSafeText(value) {
  return String(value || '').trim()
}

async function getGoalOwnedByUser(goalId, userId) {
  const [rows] = await pool.query(
    'SELECT id, user_id AS userId, target_amount AS targetAmount, current_amount AS currentAmount, status FROM savings_goals WHERE id = ? AND user_id = ?',
    [goalId, userId],
  )

  return rows[0] || null
}

router.use(requireAuth)
router.use(requireActiveAccount)

router.get('/savings-goals', async (req, res) => {
  try {
    const [goals] = await pool.query(
      `
      SELECT
        id,
        title,
        target_amount AS targetAmount,
        current_amount AS currentAmount,
        due_date AS dueDate,
        reminder_frequency_hours AS reminderFrequencyHours,
        reminder_enabled AS reminderEnabled,
        status,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM savings_goals
      WHERE user_id = ?
      ORDER BY created_at DESC, id DESC
      `,
      [req.user.id],
    )

    const [recentContributions] = await pool.query(
      `
      SELECT
        id,
        goal_id AS goalId,
        amount,
        contribution_date AS contributionDate,
        note,
        created_at AS createdAt
      FROM savings_contributions
      WHERE user_id = ?
      ORDER BY contribution_date DESC, id DESC
      LIMIT 100
      `,
      [req.user.id],
    )

    const normalizedGoals = goals.map((item) => {
      const targetAmount = Number(item.targetAmount || 0)
      const currentAmount = Number(item.currentAmount || 0)
      const pendingAmount = Math.max(0, targetAmount - currentAmount)
      const progressPercent = targetAmount > 0
        ? Math.min(100, Number(((currentAmount / targetAmount) * 100).toFixed(2)))
        : 0

      return {
        ...item,
        targetAmount,
        currentAmount,
        pendingAmount,
        progressPercent,
      }
    })

    res.json({ goals: normalizedGoals, contributions: recentContributions })
  } catch (error) {
    console.error('Error en GET /savings-goals:', error)
    res.status(500).json({ message: 'No se pudieron obtener las metas de ahorro' })
  }
})

router.post('/savings-goals', async (req, res) => {
  try {
    const title = toSafeText(req.body.title)
    const targetAmount = parsePositiveAmount(req.body.targetAmount)
    const dueDate = parseOptionalDate(req.body.dueDate)
    const reminderFrequencyHours = parseFrequencyHours(req.body.reminderFrequencyHours)
    const reminderEnabled = req.body.reminderEnabled !== false

    if (!title || !targetAmount || !reminderFrequencyHours) {
      return res.status(400).json({ message: 'Faltan campos requeridos para crear la meta' })
    }

    if (title.length > 120) {
      return res.status(400).json({ message: 'El titulo no puede superar 120 caracteres' })
    }

    if (req.body.dueDate && !dueDate) {
      return res.status(400).json({ message: 'La fecha objetivo debe tener formato YYYY-MM-DD' })
    }

    const [result] = await pool.query(
      `
      INSERT INTO savings_goals (user_id, title, target_amount, current_amount, due_date, reminder_frequency_hours, reminder_enabled, status)
      VALUES (?, ?, ?, 0, ?, ?, ?, 'active')
      `,
      [req.user.id, title, targetAmount, dueDate, reminderFrequencyHours, reminderEnabled],
    )

    const [rows] = await pool.query(
      `
      SELECT
        id,
        title,
        target_amount AS targetAmount,
        current_amount AS currentAmount,
        due_date AS dueDate,
        reminder_frequency_hours AS reminderFrequencyHours,
        reminder_enabled AS reminderEnabled,
        status,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM savings_goals
      WHERE id = ? AND user_id = ?
      `,
      [result.insertId, req.user.id],
    )

    const created = rows[0]
    const target = Number(created.targetAmount || 0)
    const current = Number(created.currentAmount || 0)

    res.status(201).json({
      ...created,
      targetAmount: target,
      currentAmount: current,
      pendingAmount: Math.max(0, target - current),
      progressPercent: target > 0 ? Math.min(100, Number(((current / target) * 100).toFixed(2))) : 0,
    })
  } catch (error) {
    console.error('Error en POST /savings-goals:', error)
    res.status(500).json({ message: 'No se pudo crear la meta de ahorro' })
  }
})

router.put('/savings-goals/:id', async (req, res) => {
  try {
    const goalId = Number(req.params.id)
    if (!Number.isInteger(goalId) || goalId < 1) {
      return res.status(400).json({ message: 'ID de meta invalido' })
    }

    const ownedGoal = await getGoalOwnedByUser(goalId, req.user.id)
    if (!ownedGoal) {
      return res.status(404).json({ message: 'Meta no encontrada' })
    }

    const title = toSafeText(req.body.title)
    const targetAmount = parsePositiveAmount(req.body.targetAmount)
    const dueDate = req.body.dueDate ? parseOptionalDate(req.body.dueDate) : null
    const reminderFrequencyHours = parseFrequencyHours(req.body.reminderFrequencyHours)
    const reminderEnabled = req.body.reminderEnabled !== false
    const status = toSafeText(req.body.status).toLowerCase()

    if (!title || !targetAmount || !reminderFrequencyHours || !['active', 'paused', 'completed'].includes(status)) {
      return res.status(400).json({ message: 'Datos invalidos para actualizar la meta' })
    }

    if (req.body.dueDate && !dueDate) {
      return res.status(400).json({ message: 'La fecha objetivo debe tener formato YYYY-MM-DD' })
    }

    await pool.query(
      `
      UPDATE savings_goals
      SET title = ?, target_amount = ?, due_date = ?, reminder_frequency_hours = ?, reminder_enabled = ?, status = ?
      WHERE id = ? AND user_id = ?
      `,
      [title, targetAmount, dueDate, reminderFrequencyHours, reminderEnabled, status, goalId, req.user.id],
    )

    const [rows] = await pool.query(
      `
      SELECT
        id,
        title,
        target_amount AS targetAmount,
        current_amount AS currentAmount,
        due_date AS dueDate,
        reminder_frequency_hours AS reminderFrequencyHours,
        reminder_enabled AS reminderEnabled,
        status,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM savings_goals
      WHERE id = ? AND user_id = ?
      `,
      [goalId, req.user.id],
    )

    const updated = rows[0]
    const target = Number(updated.targetAmount || 0)
    const current = Number(updated.currentAmount || 0)

    res.json({
      ...updated,
      targetAmount: target,
      currentAmount: current,
      pendingAmount: Math.max(0, target - current),
      progressPercent: target > 0 ? Math.min(100, Number(((current / target) * 100).toFixed(2))) : 0,
    })
  } catch (error) {
    console.error('Error en PUT /savings-goals/:id:', error)
    res.status(500).json({ message: 'No se pudo actualizar la meta de ahorro' })
  }
})

router.delete('/savings-goals/:id', async (req, res) => {
  try {
    const goalId = Number(req.params.id)
    if (!Number.isInteger(goalId) || goalId < 1) {
      return res.status(400).json({ message: 'ID de meta invalido' })
    }

    const [result] = await pool.query('DELETE FROM savings_goals WHERE id = ? AND user_id = ?', [goalId, req.user.id])
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Meta no encontrada' })
    }

    res.status(204).send()
  } catch (error) {
    console.error('Error en DELETE /savings-goals/:id:', error)
    res.status(500).json({ message: 'No se pudo eliminar la meta de ahorro' })
  }
})

router.post('/savings-goals/:id/contributions', async (req, res) => {
  const connection = await pool.getConnection()

  try {
    const goalId = Number(req.params.id)
    const amount = parsePositiveAmount(req.body.amount)
    const contributionDate = parseOptionalDate(req.body.contributionDate) || new Date().toISOString().slice(0, 10)
    const noteRaw = req.body.note == null ? '' : String(req.body.note)
    const note = noteRaw.trim()

    if (!Number.isInteger(goalId) || goalId < 1) {
      return res.status(400).json({ message: 'ID de meta invalido' })
    }

    if (!amount) {
      return res.status(400).json({ message: 'Monto de aporte invalido' })
    }

    if (!contributionDate) {
      return res.status(400).json({ message: 'Fecha de aporte invalida' })
    }

    if (note.length > 255) {
      return res.status(400).json({ message: 'La nota no puede superar 255 caracteres' })
    }

    await connection.beginTransaction()

    const [goalRows] = await connection.query(
      'SELECT id, target_amount AS targetAmount, current_amount AS currentAmount, status FROM savings_goals WHERE id = ? AND user_id = ? FOR UPDATE',
      [goalId, req.user.id],
    )

    if (goalRows.length === 0) {
      await connection.rollback()
      return res.status(404).json({ message: 'Meta no encontrada' })
    }

    const goal = goalRows[0]
    if (goal.status === 'paused') {
      await connection.rollback()
      return res.status(400).json({ message: 'No puedes aportar a una meta pausada' })
    }

    await connection.query(
      `
      INSERT INTO savings_contributions (goal_id, user_id, amount, contribution_date, note)
      VALUES (?, ?, ?, ?, ?)
      `,
      [goalId, req.user.id, amount, contributionDate, note || null],
    )

    const nextCurrentAmount = Number(goal.currentAmount || 0) + amount
    const targetAmount = Number(goal.targetAmount || 0)
    const nextStatus = nextCurrentAmount >= targetAmount ? 'completed' : 'active'

    await connection.query(
      'UPDATE savings_goals SET current_amount = ?, status = ? WHERE id = ? AND user_id = ?',
      [nextCurrentAmount, nextStatus, goalId, req.user.id],
    )

    await connection.commit()

    const pendingAmount = Math.max(0, targetAmount - nextCurrentAmount)
    const progressPercent = targetAmount > 0
      ? Math.min(100, Number(((nextCurrentAmount / targetAmount) * 100).toFixed(2)))
      : 0

    return res.status(201).json({
      goalId,
      currentAmount: Number(nextCurrentAmount.toFixed(2)),
      status: nextStatus,
      pendingAmount,
      progressPercent,
    })
  } catch (error) {
    await connection.rollback()
    console.error('Error en POST /savings-goals/:id/contributions:', error)
    return res.status(500).json({ message: 'No se pudo registrar el aporte de ahorro' })
  } finally {
    connection.release()
  }
})

export default router

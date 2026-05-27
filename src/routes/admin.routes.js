import { Router } from 'express'
import pool from '../db.js'
import { requireAuth, requireRole } from '../middleware/auth.middleware.js'

const router = Router()
const ALLOWED_USER_STATUSES = new Set(['pending', 'active', 'blocked'])

function parsePositiveId(value) {
  const id = Number(value)
  if (!Number.isInteger(id) || id < 1) return null
  return id
}

function toSafeString(value) {
  return String(value || '').trim()
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

router.use('/admin', requireAuth, requireRole('admin'))

router.get('/admin/overview', async (req, res) => {
  try {
    const [usersRows] = await pool.query(
      `
      SELECT
        COUNT(*) AS totalUsers,
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pendingUsers,
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS activeUsers,
        SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END) AS adminUsers
      FROM users
      `,
    )

    const [financeRows] = await pool.query(
      `
      SELECT
        COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS income,
        COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expense,
        COUNT(*) AS movements
      FROM expenses
      `,
    )

    res.json({
      users: {
        totalUsers: Number(usersRows[0].totalUsers || 0),
        pendingUsers: Number(usersRows[0].pendingUsers || 0),
        activeUsers: Number(usersRows[0].activeUsers || 0),
        adminUsers: Number(usersRows[0].adminUsers || 0),
      },
      finance: {
        income: Number(financeRows[0].income || 0),
        expense: Number(financeRows[0].expense || 0),
        movements: Number(financeRows[0].movements || 0),
      },
    })
  } catch (error) {
    console.error('Error en GET /admin/overview:', error)
    res.status(500).json({ message: 'No se pudo obtener el resumen de admin' })
  }
})

router.get('/admin/users', async (req, res) => {
  try {
    const [rows] = await pool.query(
      `
      SELECT id, name, last_name AS lastName, email, profession, monthly_income AS monthlyIncome, role, status, created_at AS createdAt
      FROM users
      ORDER BY created_at DESC, id DESC
      `,
    )

    res.json(rows)
  } catch (error) {
    console.error('Error en GET /admin/users:', error)
    res.status(500).json({ message: 'No se pudieron obtener los usuarios' })
  }
})

router.put('/admin/users/:id/approve', async (req, res) => {
  try {
    const id = parsePositiveId(req.params.id)
    if (!id) {
      return res.status(400).json({ message: 'ID invalido' })
    }

    const [result] = await pool.query(
      `
      UPDATE users
      SET status = 'active'
      WHERE id = ? AND role = 'user'
      `,
      [id],
    )

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Usuario no encontrado o no es validable' })
    }

    const [rows] = await pool.query(
      `
      SELECT id, name, last_name AS lastName, email, profession, monthly_income AS monthlyIncome, role, status, created_at AS createdAt
      FROM users
      WHERE id = ?
      `,
      [id],
    )

    res.json(rows[0])
  } catch (error) {
    console.error('Error en PUT /admin/users/:id/approve:', error)
    res.status(500).json({ message: 'No se pudo aprobar el usuario' })
  }
})

router.put('/admin/users/:id/block', async (req, res) => {
  try {
    const id = parsePositiveId(req.params.id)
    if (!id) {
      return res.status(400).json({ message: 'ID invalido' })
    }

    const [result] = await pool.query(
      `
      UPDATE users
      SET status = 'blocked'
      WHERE id = ? AND role = 'user'
      `,
      [id],
    )

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Usuario no encontrado o no es bloqueable' })
    }

    const [rows] = await pool.query(
      `
      SELECT id, name, last_name AS lastName, email, profession, monthly_income AS monthlyIncome, role, status, created_at AS createdAt
      FROM users
      WHERE id = ?
      `,
      [id],
    )

    res.json(rows[0])
  } catch (error) {
    console.error('Error en PUT /admin/users/:id/block:', error)
    res.status(500).json({ message: 'No se pudo bloquear el usuario' })
  }
})

router.put('/admin/users/:id', async (req, res) => {
  try {
    const id = parsePositiveId(req.params.id)
    if (!id) {
      return res.status(400).json({ message: 'ID invalido' })
    }

    if (id === req.user.id) {
      return res.status(400).json({ message: 'No puedes editar tu propio usuario desde este modulo' })
    }

    const name = toSafeString(req.body.name)
    const email = toSafeString(req.body.email).toLowerCase()
    const status = toSafeString(req.body.status).toLowerCase()

    if (!name || !email || !status) {
      return res.status(400).json({ message: 'Faltan campos requeridos' })
    }

    if (name.length < 2 || name.length > 120) {
      return res.status(400).json({ message: 'El nombre debe tener entre 2 y 120 caracteres' })
    }

    if (!isValidEmail(email)) {
      return res.status(400).json({ message: 'Correo invalido' })
    }

    if (!ALLOWED_USER_STATUSES.has(status)) {
      return res.status(400).json({ message: 'Estado invalido' })
    }

    const [emailRows] = await pool.query('SELECT id FROM users WHERE email = ? AND id <> ?', [email, id])
    if (emailRows.length > 0) {
      return res.status(409).json({ message: 'El correo ya esta en uso por otro usuario' })
    }

    const [result] = await pool.query(
      `
      UPDATE users
      SET name = ?, email = ?, status = ?
      WHERE id = ? AND role = 'user'
      `,
      [name, email, status, id],
    )

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Usuario no encontrado o no editable' })
    }

    const [rows] = await pool.query(
      `
      SELECT id, name, last_name AS lastName, email, profession, monthly_income AS monthlyIncome, role, status, created_at AS createdAt
      FROM users
      WHERE id = ?
      `,
      [id],
    )

    return res.json(rows[0])
  } catch (error) {
    console.error('Error en PUT /admin/users/:id:', error)
    return res.status(500).json({ message: 'No se pudo editar el usuario' })
  }
})

router.delete('/admin/users/:id', async (req, res) => {
  try {
    const id = parsePositiveId(req.params.id)
    if (!id) {
      return res.status(400).json({ message: 'ID invalido' })
    }

    if (id === req.user.id) {
      return res.status(400).json({ message: 'No puedes eliminar tu propio usuario' })
    }

    const [result] = await pool.query('DELETE FROM users WHERE id = ? AND role = ?', [id, 'user'])

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Usuario no encontrado o no eliminable' })
    }

    return res.status(204).send()
  } catch (error) {
    console.error('Error en DELETE /admin/users/:id:', error)
    return res.status(500).json({ message: 'No se pudo eliminar el usuario' })
  }
})

export default router

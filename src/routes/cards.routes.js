import { Router } from 'express'
import pool from '../db.js'
import { requireAuth, requireActiveAccount } from '../middleware/auth.middleware.js'

const router = Router()

function parsePositiveId(value) {
  const id = Number(value)
  if (!Number.isInteger(id) || id < 1) return null
  return id
}

function toSafeString(value) {
  return String(value || '').trim()
}

function parseMoney(value) {
  const amount = Number(value)
  if (!Number.isFinite(amount) || amount < 0) return null
  return amount
}

function parseDay(value) {
  const day = Number(value)
  if (!Number.isInteger(day) || day < 1 || day > 31) return null
  return day
}

function parseLast4FromInput(last4, cardNumber) {
  const fromLast4 = toSafeString(last4)
  if (/^\d{4}$/.test(fromLast4)) return fromLast4

  const rawCardNumber = toSafeString(cardNumber)
  if (rawCardNumber && !/^\d+$/.test(rawCardNumber)) {
    return ''
  }

  const digits = rawCardNumber
  if (digits.length >= 4) {
    return digits.slice(-4)
  }

  return ''
}

function parseCardPayload(body) {
  const alias = toSafeString(body.alias)
  const brand = toSafeString(body.brand)
  const holderName = toSafeString(body.holderName)
  const last4 = parseLast4FromInput(body.last4, body.cardNumber)
  const billingDay = parseDay(body.billingDay)
  const dueDay = parseDay(body.dueDay)
  const limitAmount = parseMoney(body.limitAmount)
  const isActive = body.isActive === undefined ? true : Boolean(body.isActive)

  return {
    alias,
    brand,
    holderName,
    last4,
    billingDay,
    dueDay,
    limitAmount,
    isActive,
  }
}

router.use(requireAuth)
router.use(requireActiveAccount)

router.get('/cards', async (req, res) => {
  try {
    const [rows] = await pool.query(
      `
      SELECT
        id,
        alias,
        brand,
        holder_name AS holderName,
        last4,
        billing_day AS billingDay,
        due_day AS dueDay,
        limit_amount AS limitAmount,
        is_active AS isActive,
        created_at AS createdAt
      FROM credit_cards
      WHERE user_id = ?
      ORDER BY created_at DESC, id DESC
      `,
      [req.user.id],
    )

    return res.json(rows.map((row) => ({
      ...row,
      limitAmount: Number(row.limitAmount || 0),
      isActive: Boolean(row.isActive),
    })))
  } catch (error) {
    console.error('Error en GET /cards:', error)
    return res.status(500).json({ message: 'No se pudieron obtener las tarjetas' })
  }
})

router.post('/cards', async (req, res) => {
  try {
    const payload = parseCardPayload(req.body)

    if (!payload.alias || !payload.brand || !payload.holderName || !payload.last4 || payload.billingDay == null || payload.dueDay == null || payload.limitAmount == null) {
      return res.status(400).json({ message: 'Faltan campos requeridos de la tarjeta' })
    }

    if (payload.alias.length > 80 || payload.brand.length > 40 || payload.holderName.length > 180) {
      return res.status(400).json({ message: 'Datos de tarjeta fuera de rango permitido' })
    }

    const [result] = await pool.query(
      `
      INSERT INTO credit_cards (user_id, alias, brand, holder_name, last4, billing_day, due_day, limit_amount, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        req.user.id,
        payload.alias,
        payload.brand,
        payload.holderName,
        payload.last4,
        payload.billingDay,
        payload.dueDay,
        payload.limitAmount,
        payload.isActive,
      ],
    )

    const [rows] = await pool.query(
      `
      SELECT
        id,
        alias,
        brand,
        holder_name AS holderName,
        last4,
        billing_day AS billingDay,
        due_day AS dueDay,
        limit_amount AS limitAmount,
        is_active AS isActive,
        created_at AS createdAt
      FROM credit_cards
      WHERE id = ? AND user_id = ?
      `,
      [result.insertId, req.user.id],
    )

    return res.status(201).json({
      ...rows[0],
      limitAmount: Number(rows[0].limitAmount || 0),
      isActive: Boolean(rows[0].isActive),
    })
  } catch (error) {
    console.error('Error en POST /cards:', error)
    return res.status(500).json({ message: 'No se pudo guardar la tarjeta' })
  }
})

router.put('/cards/:id', async (req, res) => {
  try {
    const id = parsePositiveId(req.params.id)
    if (!id) {
      return res.status(400).json({ message: 'ID invalido' })
    }

    const payload = parseCardPayload(req.body)

    if (!payload.alias || !payload.brand || !payload.holderName || !payload.last4 || payload.billingDay == null || payload.dueDay == null || payload.limitAmount == null) {
      return res.status(400).json({ message: 'Faltan campos requeridos de la tarjeta' })
    }

    if (payload.alias.length > 80 || payload.brand.length > 40 || payload.holderName.length > 180) {
      return res.status(400).json({ message: 'Datos de tarjeta fuera de rango permitido' })
    }

    const [result] = await pool.query(
      `
      UPDATE credit_cards
      SET alias = ?, brand = ?, holder_name = ?, last4 = ?, billing_day = ?, due_day = ?, limit_amount = ?, is_active = ?
      WHERE id = ? AND user_id = ?
      `,
      [
        payload.alias,
        payload.brand,
        payload.holderName,
        payload.last4,
        payload.billingDay,
        payload.dueDay,
        payload.limitAmount,
        payload.isActive,
        id,
        req.user.id,
      ],
    )

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Tarjeta no encontrada' })
    }

    const [rows] = await pool.query(
      `
      SELECT
        id,
        alias,
        brand,
        holder_name AS holderName,
        last4,
        billing_day AS billingDay,
        due_day AS dueDay,
        limit_amount AS limitAmount,
        is_active AS isActive,
        created_at AS createdAt
      FROM credit_cards
      WHERE id = ? AND user_id = ?
      `,
      [id, req.user.id],
    )

    return res.json({
      ...rows[0],
      limitAmount: Number(rows[0].limitAmount || 0),
      isActive: Boolean(rows[0].isActive),
    })
  } catch (error) {
    console.error('Error en PUT /cards/:id:', error)
    return res.status(500).json({ message: 'No se pudo actualizar la tarjeta' })
  }
})

router.delete('/cards/:id', async (req, res) => {
  try {
    const id = parsePositiveId(req.params.id)
    if (!id) {
      return res.status(400).json({ message: 'ID invalido' })
    }

    const [result] = await pool.query('DELETE FROM credit_cards WHERE id = ? AND user_id = ?', [id, req.user.id])

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Tarjeta no encontrada' })
    }

    return res.status(204).send()
  } catch (error) {
    console.error('Error en DELETE /cards/:id:', error)
    return res.status(500).json({ message: 'No se pudo eliminar la tarjeta' })
  }
})

export default router

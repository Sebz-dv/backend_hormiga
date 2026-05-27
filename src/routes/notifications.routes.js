import { Router } from 'express'
import pool from '../db.js'
import { requireAuth } from '../middleware/auth.middleware.js'

const router = Router()

function toSafeText(value) {
  return String(value || '').trim()
}

router.use(requireAuth)

router.get('/notifications', async (req, res) => {
  try {
    const limitRaw = Number(req.query.limit)
    const limit = Number.isInteger(limitRaw) ? Math.max(1, Math.min(limitRaw, 200)) : 50

    const [rows] = await pool.query(
      `
      SELECT
        id,
        type,
        title,
        message,
        dedupe_key AS dedupeKey,
        is_read AS isRead,
        metadata_json AS metadata,
        created_at AS createdAt,
        read_at AS readAt
      FROM notifications
      WHERE user_id = ?
      ORDER BY created_at DESC, id DESC
      LIMIT ?
      `,
      [req.user.id, limit],
    )

    res.json({
      items: rows.map((item) => ({
        ...item,
        isRead: Boolean(item.isRead),
      })),
      unreadCount: rows.filter((item) => !item.isRead).length,
    })
  } catch (error) {
    console.error('Error en GET /notifications:', error)
    res.status(500).json({ message: 'No se pudieron obtener las notificaciones' })
  }
})

router.post('/notifications', async (req, res) => {
  try {
    const type = toSafeText(req.body.type) || 'system'
    const title = toSafeText(req.body.title)
    const message = toSafeText(req.body.message)
    const dedupeKey = toSafeText(req.body.dedupeKey) || null
    const metadata = req.body.metadata ?? null

    if (!title || !message) {
      return res.status(400).json({ message: 'Titulo y mensaje son requeridos' })
    }

    if (title.length > 160 || message.length > 255) {
      return res.status(400).json({ message: 'Titulo o mensaje exceden el limite permitido' })
    }

    const [result] = await pool.query(
      `
      INSERT INTO notifications (user_id, type, title, message, dedupe_key, metadata_json)
      VALUES (?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)
      `,
      [req.user.id, type, title, message, dedupeKey, metadata ? JSON.stringify(metadata) : null],
    )

    const [rows] = await pool.query(
      `
      SELECT
        id,
        type,
        title,
        message,
        dedupe_key AS dedupeKey,
        is_read AS isRead,
        metadata_json AS metadata,
        created_at AS createdAt,
        read_at AS readAt
      FROM notifications
      WHERE id = ? AND user_id = ?
      `,
      [result.insertId, req.user.id],
    )

    if (rows.length === 0) {
      return res.status(500).json({ message: 'No se pudo confirmar la notificacion guardada' })
    }

    return res.status(201).json({
      ...rows[0],
      isRead: Boolean(rows[0].isRead),
    })
  } catch (error) {
    console.error('Error en POST /notifications:', error)
    return res.status(500).json({ message: 'No se pudo guardar la notificacion' })
  }
})

router.put('/notifications/:id/read', async (req, res) => {
  try {
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id < 1) {
      return res.status(400).json({ message: 'ID de notificacion invalido' })
    }

    const [result] = await pool.query(
      'UPDATE notifications SET is_read = TRUE, read_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?',
      [id, req.user.id],
    )

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Notificacion no encontrada' })
    }

    return res.status(204).send()
  } catch (error) {
    console.error('Error en PUT /notifications/:id/read:', error)
    return res.status(500).json({ message: 'No se pudo actualizar la notificacion' })
  }
})

router.put('/notifications/read-all', async (req, res) => {
  try {
    await pool.query(
      'UPDATE notifications SET is_read = TRUE, read_at = CURRENT_TIMESTAMP WHERE user_id = ? AND is_read = FALSE',
      [req.user.id],
    )

    return res.status(204).send()
  } catch (error) {
    console.error('Error en PUT /notifications/read-all:', error)
    return res.status(500).json({ message: 'No se pudieron marcar las notificaciones' })
  }
})

export default router

import jwt from 'jsonwebtoken'
import dotenv from 'dotenv'
import pool from '../db.js'

dotenv.config()

export function requireAuth(req, res, next) {
  const authorization = req.headers.authorization || ''
  const token = authorization.startsWith('Bearer ')
    ? authorization.slice(7)
    : null

  if (!token) {
    return res.status(401).json({ message: 'Token requerido' })
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret-change-me')
    req.user = {
      id: payload.id,
      email: payload.email,
      name: payload.name,
      role: payload.role || 'user',
    }
    return next()
  } catch (error) {
    console.error('Token invalido o expirado:', error)
    return res.status(401).json({ message: 'Token invalido o expirado' })
  }
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Token requerido' })
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: 'No tienes permisos para esta accion' })
    }

    return next()
  }
}

export async function requireActiveAccount(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: 'Token requerido' })
  }

  if (req.user.role === 'admin') {
    return next()
  }

  try {
    const [rows] = await pool.query('SELECT status FROM users WHERE id = ?', [req.user.id])

    if (rows.length === 0) {
      return res.status(401).json({ message: 'Usuario no encontrado' })
    }

    const currentStatus = rows[0].status
    req.user.status = currentStatus

    if (currentStatus !== 'active') {
      return res.status(403).json({ message: 'Tu usuario esta pendiente de validacion' })
    }

    return next()
  } catch (error) {
    console.error('Error al validar estado de usuario:', error)
    return res.status(500).json({ message: 'No se pudo validar el estado del usuario' })
  }
}

import { Router } from 'express'

const router = Router()

const SUPPORTED = ['EUR', 'CLP', 'MXN', 'COP', 'PEN', 'ARS']

router.get('/rates', async (req, res) => {
  try {
    const targets = SUPPORTED.join(',')
    const upstream = await fetch(`https://api.frankfurter.app/latest?from=USD&to=${targets}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    })

    if (!upstream.ok) {
      return res.status(502).json({ message: 'Error al obtener tasas de cambio' })
    }

    const data = await upstream.json()
    res.json(data)
  } catch {
    res.status(502).json({ message: 'No se pudo contactar el servicio de tasas de cambio' })
  }
})

export default router

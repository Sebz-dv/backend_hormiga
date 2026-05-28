import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import expensesRouter from './routes/expenses.routes.js'
import authRouter from './routes/auth.routes.js'
import adminRouter from './routes/admin.routes.js'
import cardsRouter from './routes/cards.routes.js'
import savingsRouter from './routes/savings.routes.js'
import budgetsRouter from './routes/budgets.routes.js'
import notificationsRouter from './routes/notifications.routes.js'
import ratesRouter from './routes/rates.routes.js'
import { initializeDatabase } from './db/init.js'
import { seedAdminUser } from './db/seed.js'

dotenv.config()

const app = express()
const port = Number(process.env.PORT) || 4000
const corsOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173,https://hormiga.site,https://www.hormiga.site')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)
const corsOriginPatterns = (process.env.CORS_ORIGIN_PATTERNS || '*.hormiga.site')
  .split(',')
  .map((pattern) => pattern.trim().toLowerCase())
  .filter(Boolean)

const rateLimitWindowMs = Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000
const rateLimitMax = Number(process.env.RATE_LIMIT_MAX) || 300
const authRateLimitMax = Number(process.env.AUTH_RATE_LIMIT_MAX) || 20

if (process.env.TRUST_PROXY === 'true') {
  app.set('trust proxy', 1)
}

function matchesOriginPattern(origin, patterns) {
  try {
    const hostname = new URL(origin).hostname.toLowerCase()
    return patterns.some((pattern) => {
      if (pattern.startsWith('*.')) {
        const suffix = pattern.slice(1)
        return hostname.endsWith(suffix)
      }

      return hostname === pattern
    })
  } catch {
    return false
  }
}

const allowedOriginSet = new Set(corsOrigins)

function resolveCorsOrigin(origin, callback) {
  // Permite requests server-to-server y health checks sin cabecera Origin.
  if (!origin) {
    callback(null, true)
    return
  }

  if (allowedOriginSet.has(origin) || matchesOriginPattern(origin, corsOriginPatterns)) {
    callback(null, true)
    return
  }

  callback(new Error('Origen no permitido por CORS'))
}

app.disable('x-powered-by')
app.use(
  helmet({
    crossOriginResourcePolicy: false,
  }),
)
app.use(
  cors({
    origin: resolveCorsOrigin,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }),
)
app.use(
  rateLimit({
    windowMs: rateLimitWindowMs,
    max: rateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
  }),
)
app.use(express.json({ limit: '100kb' }))

const authLimiter = rateLimit({
  windowMs: rateLimitWindowMs,
  max: authRateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Demasiados intentos de autenticacion. Intenta mas tarde.' },
})

app.use('/api/auth', authLimiter)
app.use('/api', authRouter)
app.use('/api', expensesRouter)
app.use('/api', adminRouter)
app.use('/api', cardsRouter)
app.use('/api', savingsRouter)
app.use('/api', budgetsRouter)
app.use('/api', notificationsRouter)
app.use('/api', ratesRouter)

app.use('/api', (_, res) => {
  res.status(404).json({ message: 'Endpoint no encontrado' })
})

app.use((error, _, res, __) => {
  console.error('Error no controlado:', error)
  res.status(500).json({ message: 'Error interno del servidor' })
})

async function startServer() {
  try {
    await initializeDatabase()
    await seedAdminUser()

    app.listen(port, () => {
      console.log(`Servidor corriendo en http://localhost:${port}`)
    })
  } catch (error) {
    console.error('No se pudo inicializar la base de datos:', error)
    process.exit(1)
  }
}

await startServer()

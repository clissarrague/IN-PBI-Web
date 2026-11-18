import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import session from 'express-session'
import flash from 'connect-flash'
import helmet from 'helmet'

import { supabaseAdmin } from './lib/supabase.js'
import { SupabaseSessionStore } from './lib/session-store.js'
import { exposeUser } from './middleware/auth.js'
import authRoutes from './routes/auth.js'
import accountRoutes from './routes/account.js'
import dashboardRoutes from './routes/dashboards.js'
import adminRoutes from './routes/admin.js'
import company from '../company.config.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const publicDir = path.join(__dirname, '..', 'public')
const app = express()
const isProd = process.env.NODE_ENV === 'production'

/**
 * Logo de marca para el splash. Si en public/img hay un archivo con este nombre
 * (cualquiera de las extensiones), el splash lo usa tal cual; si no, cae al SVG
 * dibujado a mano que vive en views/partials/splash.ejs. El nombre se configura
 * en company.config.js (provider.logoBasename).
 */
const LOGO_BASENAME = company.provider.logoBasename
const LOGO_EXTENSIONS = ['svg', 'png', 'webp', 'jpg', 'jpeg']

function findBrandLogo() {
  const ext = LOGO_EXTENSIONS.find((e) =>
    fs.existsSync(path.join(publicDir, 'img', `${LOGO_BASENAME}.${e}`))
  )
  return ext ? `/img/${LOGO_BASENAME}.${ext}` : null
}

// Detras de un proxy (Vercel, Render, Railway, Nginx) para que la cookie secure
// funcione y para que el rate-limit/IP de helmet vea la IP real.
app.set('trust proxy', 1)
app.set('view engine', 'ejs')
app.set('views', path.join(__dirname, 'views'))

// Defaults de vista. Express los mezcla con res.locals dando prioridad a este
// ultimo, asi que cualquier middleware que llegue a correr (exposeUser, flash)
// los pisa con el valor real. Sirven de red de seguridad para renders que
// ocurren *antes* de esos middlewares -- por ejemplo si session() o flash()
// fallan y cortan la cadena con next(err): sin esto, error.ejs explotaria por
// referenciar currentUser indefinido y terminaria en un 500 mientras renderiza
// otro 500 (ERR_HTTP_HEADERS_SENT).
app.locals.currentUser = null
app.locals.currentPath = ''
app.locals.flashSuccess = []
app.locals.flashError = []
// Personalizacion de la empresa (company.config.js), disponible en todas las vistas.
app.locals.company = company

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        // Los demos son imagenes servidas por Drive; googleusercontent es donde
        // termina redirigiendo el endpoint de miniaturas.
        imgSrc: ["'self'", 'data:', 'https://drive.google.com', 'https://*.googleusercontent.com'],
        // 'self' habilita el paso intermedio por /dashboards/:id/frame (nuestro
        // redirect server-side que oculta la URL real de Power BI del HTML); el
        // navegador chequea frame-src en cada salto de un redirect, no solo en
        // el destino final. Los otros dos son donde vive el reporte publicado.
        frameSrc: ["'self'", 'https://app.powerbi.com', 'https://*.powerbi.com'],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"]
      }
    }
  })
)

app.use(express.urlencoded({ extended: false }))
app.use(express.static(publicDir, { maxAge: isProd ? '7d' : 0 }))

// En produccion se resuelve una sola vez; en dev se chequea en cada request para
// que alcance con soltar el archivo en public/img, sin reiniciar el server.
const cachedLogo = isProd ? findBrandLogo() : null
app.use((req, res, next) => {
  res.locals.brandLogo = isProd ? cachedLogo : findBrandLogo()
  next()
})

const SESSION_MAX_AGE = 1000 * 60 * 60 * 8 // 8 horas

app.use(
  session({
    name: company.app.sessionCookieName,
    secret: process.env.SESSION_SECRET || 'dev-only-secret-cambiar',
    store: new SupabaseSessionStore({ client: supabaseAdmin, ttlMs: SESSION_MAX_AGE }),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      maxAge: SESSION_MAX_AGE
    }
  })
)

app.use(flash())
app.use((req, res, next) => {
  res.locals.flashSuccess = req.flash('success')
  res.locals.flashError = req.flash('error')
  next()
})
app.use(exposeUser)

app.get('/', (req, res) => res.redirect(req.session.user ? '/dashboards' : '/login'))
app.use(authRoutes)
app.use('/account', accountRoutes)
app.use('/dashboards', dashboardRoutes)
app.use('/admin', adminRoutes)

app.use((req, res) => {
  res.status(404).render('error', {
    title: 'No encontrado',
    code: 404,
    message: 'La página que buscás no existe.'
  })
})

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[error]', err)

  // Patron documentado por Express: si la respuesta ya empezo a enviarse (por
  // ej. un guardado de sesion que falla en segundo plano *despues* de que otro
  // handler ya respondio), no se puede volver a escribir. Hay que delegar al
  // manejador por defecto, que cierra la conexion en vez de intentar un
  // render() que va a chocar con ERR_HTTP_HEADERS_SENT.
  if (res.headersSent) {
    return next(err)
  }

  res.status(500).render('error', {
    title: 'Error',
    code: 500,
    message: isProd
      ? 'Ocurrió un error inesperado. Intentá de nuevo en unos minutos.'
      : err.message
  })
})

export default app

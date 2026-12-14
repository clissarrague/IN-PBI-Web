import fs from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vite'
import company from './company.config.js'

// Logo del proveedor: si existe public/img/<logoBasename>.(svg|png|webp|jpg|jpeg) se usa en la pantalla
// de carga, la barra superior y como favicon. Si no, la pantalla de carga cae al SVG dibujado a mano.
const EXTENSIONES = ['svg', 'png', 'webp', 'jpg', 'jpeg']
const ext = EXTENSIONES.find((e) =>
  fs.existsSync(path.resolve('public/img', `${company.provider.logoBasename}.${e}`))
)

export default defineConfig({
  define: {
    __BRAND_LOGO__: JSON.stringify(ext ? `/img/${company.provider.logoBasename}.${ext}` : null)
  }
})

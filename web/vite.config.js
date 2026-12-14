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

// Igual que TMS-Buldar Web:
// __APP_VER__: número de versión (1.01, 1.02, ...) del archivo web/VERSION; se sube en cada cambio
//              y se muestra debajo del nombre del usuario y en su menú.
// __VERSION__: fecha y hora de la compilación; se muestra en el menú del usuario.
const appVer = fs.readFileSync(new URL('./VERSION', import.meta.url), 'utf8').trim()

export default defineConfig({
  define: {
    __BRAND_LOGO__: JSON.stringify(ext ? `/img/${company.provider.logoBasename}.${ext}` : null),
    __APP_VER__: JSON.stringify(appVer),
    __VERSION__: JSON.stringify(new Date().toISOString())
  }
})

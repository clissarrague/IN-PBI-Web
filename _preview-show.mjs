import ejs from 'ejs'
import path from 'node:path'
import fs from 'node:fs'
import http from 'node:http'
import company from './company.config.js'

const root = process.cwd()
const views = path.join(root, 'src', 'views')

const render = (tabs) =>
  ejs.renderFile(path.join(views, 'dashboards', 'show.ejs'), {
    title: 'Ventas mensuales',
    dashboard: {
      id: 'bbbbbbbb-0000-4000-8000-000000000001',
      name: 'Ventas mensuales',
      description: 'Facturación por sucursal',
      category: 'Comercial'
    },
    tabs,
    currentUser: { id: 'u1', email: 'admin@pbn.com', full_name: 'Admin', role: 'admin' },
    currentPath: '/dashboards/bbbbbbbb-0000-4000-8000-000000000001',
    company,
    brandLogo: null,
    flashSuccess: [],
    flashError: []
  })

const multi = await render([
  { label: 'Resumen', url: 'about:blank#p1' },
  { label: 'Detalle', url: 'about:blank#p2' },
  { label: 'Comparativo', url: 'about:blank#p3' }
])
const single = await render([{ label: 'Ventas mensuales', url: 'about:blank#p1' }])

const checks = {
  'is-cropped presente (multi)': multi.includes('embed-frame is-cropped'),
  'is-cropped presente (single)': single.includes('embed-frame is-cropped'),
  'nav presente con 1 pagina': single.includes('data-page-tabs'),
  'contador 1 de 1': single.includes('>1 de 1<'),
  'contador 1 de 3': multi.includes('>1 de 3<'),
  'sin embed-mask': !multi.includes('embed-mask') && !single.includes('embed-mask'),
  'iframes lazy (2 con data-src)': (multi.match(/data-src=/g) || []).length === 2
}
for (const [k, v] of Object.entries(checks)) console.log(`${v ? 'OK  ' : 'FALLA'} ${k}`)

http
  .createServer((req, res) => {
    if (req.url.startsWith('/css/app.css')) {
      res.writeHead(200, { 'Content-Type': 'text/css' })
      return res.end(fs.readFileSync(path.join(root, 'public', 'css', 'app.css')))
    }
    if (req.url.startsWith('/js/app.js')) {
      res.writeHead(200, { 'Content-Type': 'text/javascript' })
      return res.end(fs.readFileSync(path.join(root, 'public', 'js', 'app.js')))
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(req.url.startsWith('/single') ? single : multi)
  })
  .listen(4322, () => console.log('\npreview en http://localhost:4322 (y /single)'))

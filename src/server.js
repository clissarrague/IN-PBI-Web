// Entrypoint para correr localmente (npm run dev / npm start). En Vercel no se
// usa este archivo: api/index.js importa la misma app de src/app.js y la
// exporta sin escuchar puerto, porque ahi el runtime maneja el ciclo de vida.
import app from './app.js'

const port = Number(process.env.PORT) || 3000
app.listen(port, () => {
  console.log(`\n  PBN BI Portal escuchando en http://localhost:${port}\n`)
})

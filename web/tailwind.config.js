/** @type {import('tailwindcss').Config} */

// El color principal cambia por cliente en tiempo de ejecución: la paleta brand-50..900 se lee de
// variables CSS (--brand-50 ... --brand-900, en formato "r g b") que calcula src/marca.js.
const brand = Object.fromEntries(
  [50, 100, 200, 300, 400, 500, 600, 700, 800, 900].map((n) => [n, `rgb(var(--brand-${n}) / <alpha-value>)`])
)

export default {
  // Las pantallas se arman en JS (src/*.js), así que Tailwind tiene que escanearlas para no purgar clases.
  content: ['./index.html', './src/**/*.js'],
  theme: {
    extend: {
      colors: { brand },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif']
      }
    }
  },
  plugins: []
}

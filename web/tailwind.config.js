import company from './company.config.js'

/** @type {import('tailwindcss').Config} */
export default {
  // Las pantallas se arman en JS (src/*.js), así que Tailwind tiene que escanearlas para no purgar clases.
  content: ['./index.html', './src/**/*.js'],
  theme: {
    extend: {
      colors: {
        // Paleta de la empresa: se edita en company.config.js (theme.brand).
        brand: company.theme.brand
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif']
      }
    }
  },
  plugins: []
}

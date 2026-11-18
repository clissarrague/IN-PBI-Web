import company from './company.config.js'

/** @type {import('tailwindcss').Config} */
export default {
  // El JS de public/ agrega y saca clases en runtime (el filtro del listado, la
  // pantalla de carga); sin escanearlo, Tailwind purga esas clases del CSS.
  content: ['./src/views/**/*.ejs', './public/js/**/*.js'],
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

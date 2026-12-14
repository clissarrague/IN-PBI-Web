/**
 * ============================================================================
 *  IN-PBI-Web: configuración de la plataforma
 * ============================================================================
 *
 *  Acá va solo lo que es del PROVEEDOR (quien construye y mantiene los tableros)
 *  y de la plataforma. Lo de cada cliente (nombre, sigla, logo, color) ya no
 *  vive en este archivo: se carga desde la consola de Clientes (#consola) y se
 *  guarda en Firestore (clientes/{id}).
 *
 *  Lo usan: src/marca.js (textos, logo, pantalla de carga y color por defecto)
 *  y vite.config.js (logo). Después de cambiar algo hay que recompilar
 *  (npm run build) o dejar corriendo npm run dev.
 * ============================================================================
 */

export default {
  // --------------------------------------------------------------------------
  // Proveedor: quien construye y mantiene los tableros (la consultora de BI).
  // --------------------------------------------------------------------------
  provider: {
    /** Nombre para textos alternativos (alt) del logo. */
    name: 'ImprintingNow',

    /** Palabra que aparece debajo del logo en la pantalla de carga. */
    splashWord: 'imprintingNow',

    /**
     * Nombre base del logo en public/img/ (sin extension). Se prueba en orden
     * .svg, .png, .webp, .jpg, .jpeg. Se usa en la pantalla de carga, en el
     * login, en la barra superior (si el cliente no tiene logo propio) y como
     * favicon. Si no existe ningun archivo, la pantalla de carga cae a un SVG
     * dibujado a mano.
     */
    logoBasename: 'imprinting-logo'
  },

  // --------------------------------------------------------------------------
  // Textos de la plataforma.
  // --------------------------------------------------------------------------
  app: {
    /** Nombre de la aplicación (pestaña del navegador y consola). */
    name: 'IN-PBI-Web',

    /** Titulo del portal en la barra superior: "<navTitle> - <nombre del cliente>". */
    navTitle: 'Gestión de tableros',

    /** Titulo grande de la pantalla de login (común a todos los clientes). */
    loginTitle: 'Portal de tableros',

    /** Subtitulo de la pantalla de login. */
    loginSubtitle: 'Ingresá con tu cuenta corporativa',

    /** Dominio de ejemplo para los placeholders de email. */
    emailDomain: 'empresa.com'
  },

  // --------------------------------------------------------------------------
  // Colores.
  // --------------------------------------------------------------------------
  theme: {
    /**
     * Color principal por defecto (login y consola). Cada cliente elige el suyo
     * en la consola; la paleta completa (50-900) se calcula a partir de este.
     */
    brandColor: '#4f46e5',

    /** Pantalla de carga de marca. Conviene que matchee el fondo del logo. */
    splashBackground: 'linear-gradient(225deg, #2f4058 0%, #182a41 52%, #0a1e33 100%)',
    splashWordColor: '#ecd6bb'
  }
}

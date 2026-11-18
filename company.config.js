/**
 * ============================================================================
 *  PERSONALIZACION POR EMPRESA
 * ============================================================================
 *
 *  Este es el UNICO archivo que hay que tocar para adaptar el portal a otra
 *  empresa cliente. Flujo para un cliente nuevo:
 *
 *    1. Clonar el repo.
 *    2. Editar los valores de este archivo (bloques `client`, `provider`,
 *       `theme` y `app`).
 *    3. Dejar los logos en public/img/ con los nombres configurados abajo.
 *    4. Copiar .env.example a .env y completar las credenciales del Supabase
 *       (y la carpeta de Drive) de ESE cliente.
 *    5. npm install && npm run build:css && npm start
 *
 *  Lo que NO vive aca (porque son secretos o cambian por entorno) va en .env:
 *  SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, SESSION_SECRET,
 *  GOOGLE_DRIVE_FOLDER_ID y GOOGLE_DRIVE_API_KEY.
 *
 *  Lo usan: src/app.js (lo expone a todas las vistas como `company`),
 *  tailwind.config.js (paleta de colores) y src/server.js (log de arranque).
 *  Despues de cambiar `theme.brand` hay que recompilar el CSS (npm run build:css
 *  o dejar corriendo npm run dev).
 * ============================================================================
 */

export default {
  // --------------------------------------------------------------------------
  // Empresa cliente: la organizacion a la que se le hace el analisis de BI.
  // --------------------------------------------------------------------------
  client: {
    /** Nombre completo. Aparece en la pestaña del navegador y en la barra superior. */
    name: 'Petroban S.R.L',

    /** Sigla de 2-4 letras para el badge de la pantalla de login. */
    shortName: 'PBN',

    /**
     * Logo del cliente (opcional), relativo a public/. Si se completa, se usa en
     * la barra superior y en el login en lugar del logo del proveedor / la sigla.
     * Ejemplo: '/img/cliente-logo.png'. null = no usar.
     */
    logo: null,

    /** Dominio de email del cliente, usado como ejemplo en los formularios. */
    emailDomain: 'empresa.com'
  },

  // --------------------------------------------------------------------------
  // Proveedor: quien construye y mantiene los tableros (la consultora de BI).
  // Normalmente no cambia entre clientes.
  // --------------------------------------------------------------------------
  provider: {
    /** Nombre para textos alternativos (alt) del logo. */
    name: 'ImprintingNow',

    /** Palabra que aparece debajo del logo en la pantalla de carga. */
    splashWord: 'imprintingNow',

    /**
     * Nombre base del logo en public/img/ (sin extension). Se prueba en orden
     * .svg, .png, .webp, .jpg, .jpeg. Se usa en la pantalla de carga, en la barra
     * superior (si el cliente no tiene logo propio) y como favicon. Si no existe
     * ningun archivo, la pantalla de carga cae a un SVG dibujado a mano.
     */
    logoBasename: 'imprinting-logo'
  },

  // --------------------------------------------------------------------------
  // Textos del portal.
  // --------------------------------------------------------------------------
  app: {
    /** Titulo del portal en la barra superior: "<navTitle> - <client.name>". */
    navTitle: 'Gestion de tableros',

    /** Titulo grande de la pantalla de login. */
    loginTitle: 'Portal de tableros',

    /** Subtitulo de la pantalla de login. */
    loginSubtitle: 'Ingresá con tu cuenta corporativa',

    /**
     * Nombre de la cookie de sesion. Conviene que sea distinto por cliente si
     * varios portales corren bajo el mismo dominio (ej. localhost en desarrollo).
     */
    sessionCookieName: 'pbn.sid'
  },

  // --------------------------------------------------------------------------
  // Colores. Requieren recompilar el CSS para `brand`.
  // --------------------------------------------------------------------------
  theme: {
    /**
     * Color principal (botones, links, foco, hover de tarjetas). Escala de
     * Tailwind 50-900. Para generar una a partir de un solo color se puede usar
     * https://uicolors.app o copiar una de https://tailwindcss.com/docs/colors
     */
    brand: {
      50: '#eef2ff',
      100: '#e0e7ff',
      200: '#c7d2fe',
      300: '#a5b4fc',
      400: '#818cf8',
      500: '#6366f1',
      600: '#4f46e5',
      700: '#4338ca',
      800: '#3730a3',
      900: '#312e81'
    },

    /**
     * Pantalla de carga de marca (no requieren recompilar). El fondo conviene
     * que matchee el fondo del logo para que el recuadro no se note.
     */
    splashBackground: 'linear-gradient(225deg, #2f4058 0%, #182a41 52%, #0a1e33 100%)',
    splashWordColor: '#ecd6bb'
  }
}

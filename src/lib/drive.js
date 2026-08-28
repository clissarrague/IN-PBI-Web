/**
 * Lista las imagenes de una carpeta de Google Drive, para mostrarlas como
 * "demos" de tableros en el listado.
 *
 * Config (variables de entorno, ambas obligatorias para que se active):
 *   GOOGLE_DRIVE_FOLDER_ID  ID de la carpeta (lo que va despues de /folders/
 *                           en la URL de Drive).
 *   GOOGLE_DRIVE_API_KEY    API key de Google Cloud con la Drive API habilitada.
 *
 * La carpeta tiene que estar compartida como "Cualquier persona con el enlace
 * puede ver": una API key sola no autentica a un usuario, asi que Drive solo
 * devuelve archivos publicos. Es lo apropiado aca — son demos, material que se
 * muestra a proposito, no datos privados.
 *
 * Si falta la config, o Drive falla, se devuelve una lista vacia: el listado de
 * tableros tiene que seguir funcionando igual. Nunca hacemos que una caida de
 * Drive rompa la pagina principal de la app.
 */

const FOLDER_ID = process.env.GOOGLE_DRIVE_FOLDER_ID
const API_KEY = process.env.GOOGLE_DRIVE_API_KEY

/** Cuanto se reusa la respuesta de Drive antes de volver a preguntarle. */
const CACHE_TTL_MS = 1000 * 60 * 10 // 10 minutos

let cache = { at: 0, items: [] }

export const isDriveConfigured = Boolean(FOLDER_ID && API_KEY)

/**
 * URL de imagen estable para un archivo publico de Drive.
 *
 * No usamos el `thumbnailLink` que devuelve la API: viene firmado y caduca en
 * horas, asi que se rompe justo cuando la cache todavia lo cree valido. Este
 * endpoint acepta el id crudo y se banca pedir un ancho concreto.
 */
function imageUrl(fileId, width) {
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w${width}`
}

/**
 * Saca la extension del nombre, para que el titulo del demo quede legible.
 *
 * Los guiones NO se tocan: se usan a proposito como separador "Area - Nombre
 * del tablero" en los archivos de la carpeta. Solo se normalizan guiones
 * bajos (un workaround comun de "no puedo poner espacios en el archivo") y
 * espacios de mas.
 */
function prettyName(fileName) {
  return String(fileName || '')
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/_+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export async function listDemoImages() {
  if (!isDriveConfigured) return []

  if (Date.now() - cache.at < CACHE_TTL_MS) return cache.items

  try {
    const url = new URL('https://www.googleapis.com/drive/v3/files')
    url.searchParams.set('q', `'${FOLDER_ID}' in parents and mimeType contains 'image/' and trashed = false`)
    url.searchParams.set('fields', 'files(id,name,mimeType)')
    url.searchParams.set('orderBy', 'name')
    url.searchParams.set('pageSize', '100')
    url.searchParams.set('key', API_KEY)

    // Timeout propio: sin esto, un Drive lento cuelga el listado de tableros.
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) })
    if (!res.ok) throw new Error(`Drive respondio ${res.status}`)

    const { files = [] } = await res.json()
    const items = files.map((f) => ({
      id: f.id,
      name: prettyName(f.name),
      thumb: imageUrl(f.id, 800),
      full: imageUrl(f.id, 1600)
    }))

    cache = { at: Date.now(), items }
    return items
  } catch (err) {
    console.error('[drive] No se pudieron listar los demos:', err.message)
    // Si habia algo cacheado, es preferible mostrarlo desactualizado que nada.
    return cache.items
  }
}

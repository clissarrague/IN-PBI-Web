/**
 * Lista las imágenes de una carpeta pública de Google Drive, para mostrarlas como "Ejemplos" en el listado.
 *
 * Config (web/.env, ambas obligatorias para que se active):
 *   VITE_GOOGLE_DRIVE_FOLDER_ID  ID de la carpeta (lo que va después de /folders/ en la URL de Drive).
 *   VITE_GOOGLE_DRIVE_API_KEY    API key de Google Cloud con la Drive API habilitada.
 *
 * Ahora la consulta sale del navegador, así que la API key viaja dentro de la app: en Google Cloud
 * restringila a la Drive API y a los dominios del portal (restricción por referente HTTP).
 * La carpeta tiene que estar compartida como "Cualquier persona con el enlace puede ver".
 *
 * Si falta la config, o Drive falla, se devuelve una lista vacía: el listado de tableros sigue funcionando.
 */
const FOLDER_ID = import.meta.env.VITE_GOOGLE_DRIVE_FOLDER_ID
const API_KEY = import.meta.env.VITE_GOOGLE_DRIVE_API_KEY

let cache = null

// URL estable para un archivo público de Drive (el thumbnailLink de la API viene firmado y caduca).
const imageUrl = (fileId, width) => `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w${width}`

// Saca la extensión; los guiones se dejan porque se usan como separador "Área - Nombre del tablero".
const prettyName = (fileName) =>
  String(fileName || '').replace(/\.[a-z0-9]+$/i, '').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim()

export async function listarEjemplos() {
  if (!FOLDER_ID || !API_KEY) return []
  if (cache) return cache
  try {
    const url = new URL('https://www.googleapis.com/drive/v3/files')
    url.searchParams.set('q', `'${FOLDER_ID}' in parents and mimeType contains 'image/' and trashed = false`)
    url.searchParams.set('fields', 'files(id,name,mimeType)')
    url.searchParams.set('orderBy', 'name')
    url.searchParams.set('pageSize', '100')
    url.searchParams.set('key', API_KEY)
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) })
    if (!res.ok) throw new Error(`Drive respondió ${res.status}`)
    const { files = [] } = await res.json()
    cache = files.map((f) => ({ id: f.id, name: prettyName(f.name), thumb: imageUrl(f.id, 800), full: imageUrl(f.id, 1600) }))
    return cache
  } catch (err) {
    console.error('[drive] No se pudieron listar los ejemplos:', err.message)
    return []
  }
}

import session from 'express-session'

const { Store } = session

/**
 * Store de sesiones sobre la tabla public.sessions de Supabase, via el cliente
 * REST (supabaseAdmin) en vez de una conexion Postgres directa.
 *
 * En serverless (Vercel) cada invocacion puede caer en una instancia nueva: el
 * MemoryStore por defecto de express-session no sobrevive entre invocaciones y
 * desloguearia usuarios al azar. Una conexion pg persistente tampoco es una
 * buena opcion sin un pooler dedicado (se agota rapido). El cliente REST no
 * mantiene conexiones abiertas, asi que no tiene ese problema, y reusa el mismo
 * patron de acceso a datos que el resto de la app.
 */
export class SupabaseSessionStore extends Store {
  constructor({ client, ttlMs = 1000 * 60 * 60 * 8, table = 'sessions' } = {}) {
    super()
    if (!client) throw new Error('SupabaseSessionStore necesita un cliente de Supabase.')
    this.client = client
    this.ttlMs = ttlMs
    this.table = table
  }

  async get(sid, cb) {
    try {
      const { data, error } = await this.client
        .from(this.table)
        .select('sess, expire')
        .eq('sid', sid)
        .maybeSingle()
      if (error) throw error
      if (!data || new Date(data.expire).getTime() <= Date.now()) return cb(null, null)
      cb(null, data.sess)
    } catch (err) {
      cb(err)
    }
  }

  async set(sid, sessionData, cb) {
    try {
      const expire = new Date(Date.now() + (sessionData.cookie?.maxAge ?? this.ttlMs))
      const { error } = await this.client
        .from(this.table)
        .upsert({ sid, sess: sessionData, expire: expire.toISOString() })
      if (error) throw error

      // Limpieza oportunista de sesiones vencidas: aprovecha una escritura de
      // cada tanto en vez de necesitar un cron aparte para una tabla que, para
      // el volumen de usuarios de este portal, crece muy despacio.
      if (Math.random() < 0.02) {
        this.client
          .from(this.table)
          .delete()
          .lt('expire', new Date().toISOString())
          .then(() => {}, () => {})
      }

      cb(null)
    } catch (err) {
      cb(err)
    }
  }

  async destroy(sid, cb) {
    try {
      const { error } = await this.client.from(this.table).delete().eq('sid', sid)
      if (error) throw error
      cb(null)
    } catch (err) {
      cb(err)
    }
  }

  async touch(sid, sessionData, cb) {
    try {
      const expire = new Date(Date.now() + (sessionData.cookie?.maxAge ?? this.ttlMs))
      const { error } = await this.client
        .from(this.table)
        .update({ expire: expire.toISOString() })
        .eq('sid', sid)
      if (error) throw error
      cb(null)
    } catch (err) {
      cb(err)
    }
  }
}

// Conexión a Firebase. La configuración viene del archivo web/.env (ver .env.example).
// Mismo esquema que TMS-Buldar Web (Authentication + Firestore + firestore.rules), en versión multi-cliente:
//   (default)       base de control: clientes/{id} y cuentas/{uid} (a qué cliente pertenece cada usuario)
//   cli-<cliente>   una base por cliente: usuarios, tableros y permisos de ese cliente
import { initializeApp, deleteApp } from 'firebase/app'
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut,
  GoogleAuthProvider, signInWithPopup, sendPasswordResetEmail, connectAuthEmulator,
  createUserWithEmailAndPassword, EmailAuthProvider, reauthenticateWithCredential, updatePassword
} from 'firebase/auth'
import {
  getFirestore, connectFirestoreEmulator, collection, doc, onSnapshot, query, where,
  getDoc, getDocs, setDoc, deleteDoc, writeBatch, arrayUnion, arrayRemove, orderBy
} from 'firebase/firestore'
import { getFunctions, httpsCallable, connectFunctionsEmulator } from 'firebase/functions'

const env = import.meta.env
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID
}
const emuladores = env.VITE_USE_EMULATORS === 'true'
const app = initializeApp(config)

export const auth = getAuth(app)
const fsControl = getFirestore(app)
// Cloud Functions (functions/index.js), en la misma región que las bases.
const fns = getFunctions(app, 'southamerica-east1')

if (emuladores) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(fsControl, '127.0.0.1', 8080)
  connectFunctionsEmulator(fns, '127.0.0.1', 5001)
}

export const login = {
  conClave: (email, clave) => signInWithEmailAndPassword(auth, email, clave),
  conGoogle: () => signInWithPopup(auth, new GoogleAuthProvider()),
  recuperar: (email) => sendPasswordResetEmail(auth, email),
  salir: () => signOut(auth),
  alCambiar: (fn) => onAuthStateChanged(auth, fn),
  // El superadmin tiene el claim "superadmin" en su token (lo asigna scripts/crear-superadmin.js).
  esSuperadmin: async (u) => (await u.getIdTokenResult()).claims.superadmin === true
}

// Cuentas de acceso: el administrador crea usuarios con correo y contraseña inicial; cada uno la puede cambiar.
export const cuentas = {
  // Se usa una segunda instancia de Firebase para no cerrar la sesión del administrador.
  async crear(email, clave) {
    const otra = initializeApp(config, 'alta-' + Date.now())
    try {
      const a = getAuth(otra)
      if (emuladores) connectAuthEmulator(a, 'http://127.0.0.1:9099', { disableWarnings: true })
      const r = await createUserWithEmailAndPassword(a, email, clave)
      await signOut(a)
      return r.user.uid
    } finally {
      await deleteApp(otra)
    }
  },
  tieneClave: () => !!auth.currentUser && auth.currentUser.providerData.some((p) => p.providerId === 'password'),
  async cambiarClave(actual, nueva) {
    const u = auth.currentUser
    await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, actual))
    await updatePassword(u, nueva)
  }
}

const conId = (s) => ({ id: s.id, ...s.data() })

// ---------------------------------------------------------------------------
// Base de control
// ---------------------------------------------------------------------------
export const control = {
  async leerCuenta(uid) {
    const s = await getDoc(doc(fsControl, 'cuentas', uid))
    return s.exists() ? s.data() : null
  },
  guardarCuenta: (uid, datos) => setDoc(doc(fsControl, 'cuentas', uid), datos),
  borrarCuenta: (uid) => deleteDoc(doc(fsControl, 'cuentas', uid)),

  async leerCliente(id) {
    const s = await getDoc(doc(fsControl, 'clientes', id))
    return s.exists() ? { id: s.id, ...s.data() } : null
  },
  escucharCliente: (id, fn, err) => onSnapshot(doc(fsControl, 'clientes', id), (s) => fn(s.exists() ? { id: s.id, ...s.data() } : null), err),
  // Solo superadmin (consola).
  escucharClientes: (fn, err) => onSnapshot(collection(fsControl, 'clientes'), (q) => fn(q.docs.map(conId)), err),
  guardarCliente: (id, datos) => setDoc(doc(fsControl, 'clientes', id), datos),
  borrarCliente: (id) => deleteDoc(doc(fsControl, 'clientes', id)),
  // Crea la base cli-<id>, le publica las reglas y marca baseLista (Cloud Function; tarda alrededor de un minuto).
  crearBase: async (id) => (await httpsCallable(fns, 'crearBaseCliente', { timeout: 540000 })({ id })).data
}

// ---------------------------------------------------------------------------
// Base de un cliente (cli-<cliente>)
// ---------------------------------------------------------------------------
const abiertas = new Map()

export function abrirCliente(cliente) {
  const dbId = cliente.baseDatos
  if (!abiertas.has(dbId)) {
    const fs = getFirestore(app, dbId)
    if (emuladores) connectFirestoreEmulator(fs, '127.0.0.1', 8080)
    abiertas.set(dbId, fs)
  }
  const fs = abiertas.get(dbId)

  const perfiles = {
    async leer(uid) {
      const s = await getDoc(doc(fs, 'usuarios', uid))
      return s.exists() ? s.data() : null
    },
    // Escucha el propio perfil: si un admin lo desactiva o le cambia el rol, la app se entera al instante.
    escuchar: (uid, fn, err) => onSnapshot(doc(fs, 'usuarios', uid), (s) => fn(s.exists() ? s.data() : null), err),
    escucharTodos: (fn, err) => onSnapshot(collection(fs, 'usuarios'), (q) => fn(q.docs.map(conId)), err),
    // El perfil vive en la base del cliente; la cuenta (a qué cliente pertenece y con qué rol) en la de
    // control. Son dos bases distintas, así que no hay una escritura única: primero se escribe la cuenta.
    // Con { cuenta: false } solo se toca el perfil (p. ej. un admin que se cambia su propio nombre: su rol
    // y estado no cambian, y las reglas no le dejan editar su propia cuenta).
    async guardar(uid, datos, { cuenta = true } = {}) {
      if (cuenta) await control.guardarCuenta(uid, { cliente: cliente.id, email: datos.email, rol: datos.rol, activo: datos.activo })
      await setDoc(doc(fs, 'usuarios', uid), datos)
    },
    async borrar(uid) {
      // Se quita al usuario de los "lectores" de cada tablero, se borra su perfil y su cuenta.
      const q = await getDocs(query(collection(fs, 'tableros'), where('lectores', 'array-contains', uid)))
      const b = writeBatch(fs)
      q.docs.forEach((d) => b.update(d.ref, { lectores: arrayRemove(uid) }))
      b.delete(doc(fs, 'usuarios', uid))
      await b.commit()
      await control.borrarCuenta(uid)
    }
  }

  const tableros = {
    // Admin: todos. Lector: solo los que lo tienen en "lectores" (la regla exige esta misma consulta).
    escuchar(perfil, fn, err) {
      const ref = collection(fs, 'tableros')
      const q = perfil.rol === 'admin' ? ref : query(ref, where('lectores', 'array-contains', perfil.uid))
      return onSnapshot(q, (s) => fn(s.docs.map(conId)), err)
    },
    async leerEmbed(id) {
      const s = await getDoc(doc(fs, 'tableros', id, 'privado', 'embed'))
      return s.exists() ? s.data().url : null
    },
    // Tableros de una colección, en el orden en que se cargaron.
    async leerPaginas(id) {
      const s = await getDocs(query(collection(fs, 'tableros', id, 'paginas'), orderBy('orden')))
      return s.docs.map((d) => ({ nombre: d.data().nombre, url: d.data().url }))
    },
    // Un tablero con su link (url) o, si es una colección, con sus tableros (paginas).
    async leerConEmbed(id) {
      const t = await getDoc(doc(fs, 'tableros', id))
      if (!t.exists()) return null
      const datos = { id: t.id, ...t.data() }
      if (datos.tipo === 'coleccion') return { ...datos, paginas: await tableros.leerPaginas(id) }
      return { ...datos, url: await tableros.leerEmbed(id) }
    },
    // Tablero y link (o colección y sus tableros) se escriben juntos, en un solo lote.
    // contenido = { url } para un tablero, o { paginas: [{ nombre, url }] } para una colección.
    async guardar(id, datos, contenido) {
      const ref = id ? doc(fs, 'tableros', id) : doc(collection(fs, 'tableros'))
      const b = writeBatch(fs)
      if (contenido.paginas) {
        const previas = id ? (await getDocs(collection(ref, 'paginas'))).docs.map((d) => d.id) : []
        const nuevas = contenido.paginas.map((_, i) => `p${String(i).padStart(3, '0')}`)
        b.set(ref, { ...datos, tipo: 'coleccion', nPaginas: contenido.paginas.length }, { merge: true })
        contenido.paginas.forEach((p, i) => b.set(doc(ref, 'paginas', nuevas[i]), { nombre: p.nombre, url: p.url, orden: i }))
        previas.filter((x) => !nuevas.includes(x)).forEach((x) => b.delete(doc(ref, 'paginas', x)))
      } else {
        b.set(ref, datos, { merge: true })
        b.set(doc(ref, 'privado', 'embed'), { url: contenido.url })
      }
      await b.commit()
      return ref.id
    },
    async borrar(id) {
      const ref = doc(fs, 'tableros', id)
      const b = writeBatch(fs)
      for (const d of (await getDocs(collection(ref, 'paginas'))).docs) b.delete(d.ref)
      b.delete(doc(ref, 'privado', 'embed'))
      b.delete(ref)
      await b.commit()
    },
    // Permisos: cambios = [{ id, lectores }] (lista completa por tablero) o
    // [{ id, agregar: uid }] / [{ id, quitar: uid }] para tocar a un solo usuario.
    async guardarPermisos(cambios) {
      for (let i = 0; i < cambios.length; i += 400) {
        const b = writeBatch(fs)
        for (const c of cambios.slice(i, i + 400)) {
          const ref = doc(fs, 'tableros', c.id)
          const actualizado = new Date().toISOString()
          if (c.lectores) b.update(ref, { lectores: c.lectores, actualizado })
          else if (c.agregar) b.update(ref, { lectores: arrayUnion(c.agregar), actualizado })
          else if (c.quitar) b.update(ref, { lectores: arrayRemove(c.quitar), actualizado })
        }
        await b.commit()
      }
    }
  }

  return { perfiles, tableros }
}

// Conexión a Firebase. La configuración viene del archivo web/.env (ver .env.example).
// Mismo esquema que TMS-Buldar Web: Authentication para las cuentas, Firestore para los datos
// y firestore.rules (en la raíz del repo) como única barrera de seguridad.
import { initializeApp, deleteApp } from 'firebase/app'
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut,
  GoogleAuthProvider, signInWithPopup, sendPasswordResetEmail, connectAuthEmulator,
  createUserWithEmailAndPassword, EmailAuthProvider, reauthenticateWithCredential, updatePassword
} from 'firebase/auth'
import {
  getFirestore, connectFirestoreEmulator, collection, doc, onSnapshot, query, where,
  getDoc, getDocs, setDoc, writeBatch, arrayUnion, arrayRemove
} from 'firebase/firestore'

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
export const fs = getFirestore(app)

if (emuladores) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(fs, '127.0.0.1', 8080)
}

export const login = {
  conClave: (email, clave) => signInWithEmailAndPassword(auth, email, clave),
  conGoogle: () => signInWithPopup(auth, new GoogleAuthProvider()),
  recuperar: (email) => sendPasswordResetEmail(auth, email),
  salir: () => signOut(auth),
  alCambiar: (fn) => onAuthStateChanged(auth, fn)
}

// Cuentas: el administrador crea usuarios con correo y contraseña inicial; cada uno la puede cambiar.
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
// Perfiles (usuarios/{uid})
// ---------------------------------------------------------------------------
export const perfiles = {
  async leer(uid) {
    const s = await getDoc(doc(fs, 'usuarios', uid))
    return s.exists() ? s.data() : null
  },
  // Primera vez que alguien entra sin perfil: queda "pendiente" hasta que un admin lo habilite.
  registrarPendiente: (u) => setDoc(doc(fs, 'usuarios', u.uid), {
    nombre: u.displayName || '', email: u.email || '', rol: 'pendiente', activo: false, creado: new Date().toISOString()
  }),
  // Escucha el propio perfil: si un admin lo desactiva o le cambia el rol, la app se entera al instante.
  escuchar: (uid, fn, err) => onSnapshot(doc(fs, 'usuarios', uid), (s) => fn(s.exists() ? s.data() : null), err),
  escucharTodos: (fn, err) => onSnapshot(collection(fs, 'usuarios'), (q) => fn(q.docs.map(conId)), err),
  guardar: (uid, datos) => setDoc(doc(fs, 'usuarios', uid), datos),
  async borrar(uid) {
    // Se quita al usuario de los "lectores" de cada tablero y después se borra su perfil.
    const q = await getDocs(query(collection(fs, 'tableros'), where('lectores', 'array-contains', uid)))
    const b = writeBatch(fs)
    q.docs.forEach((d) => b.update(d.ref, { lectores: arrayRemove(uid) }))
    b.delete(doc(fs, 'usuarios', uid))
    await b.commit()
  }
}

// ---------------------------------------------------------------------------
// Tableros (tableros/{id}) y su link privado (tableros/{id}/privado/embed)
// ---------------------------------------------------------------------------
export const tableros = {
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
  async leerConEmbed(id) {
    const [t, url] = await Promise.all([getDoc(doc(fs, 'tableros', id)), tableros.leerEmbed(id)])
    return t.exists() ? { id: t.id, ...t.data(), url } : null
  },
  // Tablero y link se escriben juntos, en un solo lote.
  async guardar(id, datos, url) {
    const ref = id ? doc(fs, 'tableros', id) : doc(collection(fs, 'tableros'))
    const b = writeBatch(fs)
    b.set(ref, datos, { merge: true })
    b.set(doc(ref, 'privado', 'embed'), { url })
    await b.commit()
    return ref.id
  },
  async borrar(id) {
    const b = writeBatch(fs)
    b.delete(doc(fs, 'tableros', id, 'privado', 'embed'))
    b.delete(doc(fs, 'tableros', id))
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


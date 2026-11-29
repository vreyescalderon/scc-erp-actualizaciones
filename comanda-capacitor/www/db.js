// Capa de datos y cuentas: Firestore + Firebase Auth (tiempo real entre dispositivos) o localStorage (modo prueba).
// Las colecciones de cada cafetería viven en locales/{localId}/{colección}. Una ruta que empieza con "/" es absoluta.
import { firebaseConfig } from './firebase-config.js';

export const modoFirebase = !!(firebaseConfig && firebaseConfig.apiKey);
const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
let fs = null, au = null, dbf = null, auth = null, appM = null;
let localId = null;
const oyentes = {};

export async function iniciar() {
  if (!modoFirebase) {
    window.addEventListener('storage', e => {
      if (e.key && e.key.startsWith('cafe_')) avisar(e.key.slice(5));
    });
    return;
  }
  appM = await import(FB + 'firebase-app.js');
  fs = await import(FB + 'firebase-firestore.js');
  au = await import(FB + 'firebase-auth.js');
  const app = appM.initializeApp(firebaseConfig);
  dbf = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache() });
  auth = au.getAuth(app);
}

// Fija la cafetería activa: desde aquí las rutas relativas apuntan a sus datos.
export function usarLocal(id) { localId = id; }
const ruta = col => col.startsWith('/') ? col.slice(1) : `locales/${localId}/${col}`;

const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const leerLocal = r => { try { return JSON.parse(localStorage.getItem('cafe_' + r)) || {}; } catch { return {}; } };
const lista = obj => Object.entries(obj).map(([id, d]) => ({ id, ...d }));
function guardarLocal(r, obj) { localStorage.setItem('cafe_' + r, JSON.stringify(obj)); avisar(r); }
const filtrar = (filas, f) => f ? filas.filter(d => d[f[0]] === f[1]) : filas;
function avisar(r) { (oyentes[r] || []).forEach(o => o.cb(filtrar(lista(leerLocal(r)), o.filtro))); }

// Escucha una colección; cb recibe el arreglo completo cada vez que cambia.
// filtro opcional [campo, valor] para traer solo los documentos con ese valor. Devuelve función para dejar de escuchar.
export function escuchar(col, cb, filtro, alError) {
  const r = ruta(col);
  if (modoFirebase) {
    const ref = filtro ? fs.query(fs.collection(dbf, r), fs.where(filtro[0], '==', filtro[1])) : fs.collection(dbf, r);
    return fs.onSnapshot(ref, s => cb(s.docs.map(d => ({ id: d.id, ...d.data() }))), e => { console.warn(r, e); alError?.(e); });
  }
  const o = { cb, filtro };
  (oyentes[r] ||= []).push(o);
  cb(filtrar(lista(leerLocal(r)), filtro));
  return () => { oyentes[r] = oyentes[r].filter(x => x !== o); };
}

// Escucha un solo documento; cb recibe sus datos (o null si no existe).
export function escucharDoc(col, id, cb) {
  if (modoFirebase) return fs.onSnapshot(fs.doc(dbf, ruta(col), id), d => cb(d.exists() ? { id: d.id, ...d.data() } : null), e => console.warn(e));
  return escuchar(col, filas => cb(filas.find(f => f.id === id) || null));
}

export async function leer(col, id) {
  if (modoFirebase) { const d = await fs.getDoc(fs.doc(dbf, ruta(col), id)); return d.exists() ? { id: d.id, ...d.data() } : null; }
  const o = leerLocal(ruta(col)); return o[id] ? { id, ...o[id] } : null;
}

// Busca documentos con campo == valor (lectura única).
export async function buscar(col, campo, valor) {
  if (modoFirebase) {
    const s = await fs.getDocs(fs.query(fs.collection(dbf, ruta(col)), fs.where(campo, '==', valor)));
    return s.docs.map(d => ({ id: d.id, ...d.data() }));
  }
  return lista(leerLocal(ruta(col))).filter(d => d[campo] === valor);
}

export function idNuevo(col) { return modoFirebase ? fs.doc(fs.collection(dbf, ruta(col))).id : nuevoId(); }

export async function agregar(col, datos) {
  if (modoFirebase) return (await fs.addDoc(fs.collection(dbf, ruta(col)), datos)).id;
  const r = ruta(col), o = leerLocal(r), id = nuevoId();
  o[id] = datos; guardarLocal(r, o); return id;
}

// Crea o reemplaza parcialmente (merge) un documento con id conocido.
export async function guardar(col, id, datos) {
  if (modoFirebase) return fs.setDoc(fs.doc(dbf, ruta(col), id), datos, { merge: true });
  const r = ruta(col), o = leerLocal(r); o[id] = { ...(o[id] || {}), ...datos }; guardarLocal(r, o);
}

export async function borrar(col, id) {
  if (modoFirebase) return fs.deleteDoc(fs.doc(dbf, ruta(col), id));
  const r = ruta(col), o = leerLocal(r); delete o[id]; guardarLocal(r, o);
}

// Suma (o resta, con delta negativo) a un campo numérico; seguro aunque varios celulares lo hagan a la vez.
export async function incrementar(col, id, campo, delta) {
  if (modoFirebase) return fs.updateDoc(fs.doc(dbf, ruta(col), id), { [campo]: fs.increment(delta) });
  const r = ruta(col), o = leerLocal(r);
  if (!o[id]) return;
  o[id][campo] = +((o[id][campo] || 0) + delta).toFixed(3); guardarLocal(r, o);
}

// ---------- Cuentas ----------
// En modo prueba se simulan en este navegador (sin seguridad real).

const cuentasLocales = () => leerLocal('/auth'.slice(1));
const guardarCuentas = o => localStorage.setItem('cafe_auth', JSON.stringify(o));
const sesionLocal = () => { try { return JSON.parse(localStorage.getItem('cafe_sesion')); } catch { return null; } };

// Llama a cb con la sesión actual ({uid, email} o null) cada vez que cambia.
export function alCambiarSesion(cb) {
  if (modoFirebase) return au.onAuthStateChanged(auth, u => cb(u ? { uid: u.uid, email: u.email } : null));
  cb(sesionLocal());
}

export async function crearCuenta(email, clave) {
  email = email.trim().toLowerCase();
  if (modoFirebase) { const r = await au.createUserWithEmailAndPassword(auth, email, clave); return { uid: r.user.uid, email }; }
  const c = cuentasLocales();
  if (c[email]) throw { code: 'auth/email-already-in-use' };
  c[email] = { clave, uid: nuevoId() }; guardarCuentas(c);
  const s = { uid: c[email].uid, email }; localStorage.setItem('cafe_sesion', JSON.stringify(s)); return s;
}

export async function entrar(email, clave) {
  email = email.trim().toLowerCase();
  if (modoFirebase) { const r = await au.signInWithEmailAndPassword(auth, email, clave); return { uid: r.user.uid, email }; }
  const c = cuentasLocales()[email];
  if (!c || c.clave !== clave) throw { code: 'auth/invalid-credential' };
  const s = { uid: c.uid, email }; localStorage.setItem('cafe_sesion', JSON.stringify(s)); return s;
}

export async function salir() {
  if (modoFirebase) return au.signOut(auth);
  localStorage.removeItem('cafe_sesion');
}

export async function recuperarClave(email) {
  if (modoFirebase) return au.sendPasswordResetEmail(auth, email.trim().toLowerCase());
  throw { code: 'modo-prueba' };
}

// Crea la cuenta de un trabajador sin cerrar la sesión del administrador (usa una segunda conexión).
export async function crearCuentaTrabajador(email, clave) {
  email = email.trim().toLowerCase();
  if (modoFirebase) {
    const sec = appM.getApps().find(a => a.name === 'secundaria') || appM.initializeApp(firebaseConfig, 'secundaria');
    const a2 = au.getAuth(sec);
    const r = await au.createUserWithEmailAndPassword(a2, email, clave);
    await au.signOut(a2);
    return r.user.uid;
  }
  const c = cuentasLocales();
  if (c[email]) throw { code: 'auth/email-already-in-use' };
  c[email] = { clave, uid: nuevoId() }; guardarCuentas(c); return c[email].uid;
}

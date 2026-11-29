import * as db from './db.js';
import { ic } from './iconos.js';
import { crearMesero } from './mesero.js';
import { crearCocina, avisoSonoro } from './cocina.js';
import { crearCaja, hoyTexto } from './caja.js';
import { crearInventario, descontarStock, stockBajo, prodBajo } from './inventario.js';
import { crearContabilidad } from './contabilidad.js';
import { crearCuentas } from './cuentas.js';
import { iniciarInstalar, instalar } from './instalar.js';
import { crearAyuda } from './ayuda.js';
import { revisarActualizacion } from './actualizar.js';

const ROLES = {
  mesero: { nombre: 'Mesero', icono: 'mesero' },
  caja: { nombre: 'Caja', icono: 'caja' },
  cocina: { nombre: 'Cocina', icono: 'cocina' },
  admin: { nombre: 'Admin', icono: 'admin' }
};
const UNIDADES = { g: 'gramos', ml: 'ml', un: 'unidades' };
const TEMAS = {
  noche: { nombre: 'Noche', fondo: '#17171a', color: '#f07b3f' },
  champagne: { nombre: 'Champagne', fondo: '#f5ecdc', color: '#8a6a3f' },
  dia: { nombre: 'Día', fondo: '#f4f5f7', color: '#2b3440' },
  azul: { nombre: 'Azul', fondo: '#eef4fb', color: '#1f5fa8' },
  verde: { nombre: 'Verde', fondo: '#eef6f0', color: '#2f7a4c' }
};
const COLECCIONES = ['productos', 'ingredientes', 'mesas', 'ajustes'];
// Solo se escuchan los pedidos de mesas aún no cobradas.
const FILTROS = { pedidos: ['activo', true], ventas: ['dia', hoyTexto()], compras: ['mes', hoyTexto().slice(0, 7)], gastos: ['mes', hoyTexto().slice(0, 7)] };

const estado = {
  rol: null,
  pestana: 'productos',
  adminVista: 'gestion',
  datos: { productos: [], ingredientes: [], mesas: [], ajustes: [], pedidos: [], ventas: [], compras: [], gastos: [], usuarios: [] },
  receta: []
};

// Nombre de la persona con la sesión iniciada (queda registrado en pedidos, ventas, compras, etc.).
estado.nombre = () => estado.usuario?.nombre || '';

function leerPref(k) { try { return localStorage.getItem('pref_' + k); } catch { return null; } }
function guardarPref(k, v) { try { v == null ? localStorage.removeItem('pref_' + k) : localStorage.setItem('pref_' + k, v); } catch {} }

const $ = s => document.querySelector(s);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pesos = n => new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(n || 0);
const num = v => { const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? 0 : n; };
const ajustes = () => estado.datos.ajustes.find(a => a.id === 'general') || {};
const ingrediente = id => estado.datos.ingredientes.find(i => i.id === id);
const porNombre = (a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es');

function aviso(texto) {
  const el = $('#aviso'); el.textContent = texto; el.classList.remove('oculto');
  clearTimeout(aviso.t); aviso.t = setTimeout(() => el.classList.add('oculto'), 2200);
}
function abrirModal(html) { $('#modalCaja').innerHTML = html; $('#modal').classList.remove('oculto'); }
function cerrarModal() { $('#modal').classList.add('oculto'); render(); }

// ---------- Pantallas ----------

function render() {
  const a = ajustes();
  const local = a.nombre || estado.local?.nombre || 'Comanda';
  document.title = local;
  aplicarTema(a.tema);
  const logo = a.logo ? `<img class="logo" src="${a.logo}" alt="">` : '';
  const salir = `<button class="salir" onclick="app.salir()">${ic('salir', 18)}<span>Salir</span></button>`;
  if (estado.cuentas.pantalla !== 'app') {
    $('#barra').innerHTML = '';
    $('#vista').innerHTML = cuentas.pantalla();
    pintarNav();
    if (estado.cuentas.pantalla === 'panel' && $('#modal').classList.contains('oculto')) ayuda.primeraVez();
    return;
  }
  if (!estado.rol) {
    $('#barra').innerHTML = `${logo}<div class="saludo"><small>Hola, ${esc(estado.nombre())} 👋</small><h1>${esc(local)}</h1></div>${ayuda.boton()}${salir}`;
    $('#vista').innerHTML = cuentas.pantallaRoles(k => ic(ROLES[k].icono, 30));
    pintarNav();
    return;
  }
  $('#barra').innerHTML = `${logo}<div class="saludo"><small>Hola, ${esc(estado.nombre())} 👋</small><h1>${esc(local)}</h1></div>${ayuda.boton()}${salir}`;
  const vista = estado.rol === 'admin' ? estado.adminVista : estado.rol;
  // Sin licencia vigente: solo Gestión (ver y exportar); el resto queda bloqueado.
  const bloqueado = !cuentas.licencia().vigente && vista !== 'gestion';
  $('#vista').innerHTML = cuentas.bandaLicencia() + (bloqueado
    ? `<div class="vacio"><span class="avatar">${ic('alerta', 34)}</span><p>Esta sección está bloqueada hasta activar la versión final.</p></div>`
    : ({ gestion: pantallaAdmin, mesas: pantallaMesero, mesero: pantallaMesero, caja: pantallaCaja, cocina: pantallaCocina })[vista]());
  pintarNav();
  if ($('#modal').classList.contains('oculto')) ayuda.primeraVez();
}

// Barra inferior solo para Admin: cambia entre las vistas de cada rol y la gestión.
function pintarNav() {
  const nav = $('#nav'), conNav = estado.rol === 'admin';
  document.body.classList.toggle('conNav', conNav);
  nav.classList.toggle('oculto', !conNav);
  if (!conNav) return;
  const items = { mesas: ['mesas', 'Mesas'], cocina: ['cocina', 'Cocina'], caja: ['caja', 'Caja'], gestion: ['admin', 'Gestión'] };
  nav.innerHTML = Object.entries(items).map(([k, [i, t]]) =>
    `<button class="${estado.adminVista === k ? 'activa' : ''}" onclick="app.vistaAdmin('${k}')"><span>${ic(i, 22)}</span>${t}</button>`).join('');
}

function pantallaAdmin() {
  const bajos = estado.datos.ingredientes.filter(stockBajo).length + estado.datos.productos.filter(prodBajo).length;
  const tabs = { productos: 'Productos', ingredientes: 'Ingredientes', inventario: 'Inventario', conta: 'Contabilidad', equipo: 'Equipo', mesas: 'Mesas', ajustes: 'Ajustes' };
  const cuerpo = ({ productos: adminProductos, ingredientes: adminIngredientes, inventario: inv.pantallaInventario, conta: conta.pantalla,
    equipo: cuentas.pantallaEquipo, mesas: adminMesas, ajustes: adminAjustes })[estado.pestana]();
  return `${bajos ? `<div class="banda">${ic('alerta', 16)} ${bajos} ${bajos === 1 ? 'artículo' : 'artículos'} con stock bajo. <a href="#" onclick="app.pestana('inventario');return false">Ver lista de compras</a></div>` : ''}
    <div class="pestanas">${Object.entries(tabs).map(([k, t]) =>
      `<button class="${estado.pestana === k ? 'activa' : ''}" onclick="app.pestana('${k}')">${t}</button>`).join('')}</div>
    ${cuerpo}`;
}


function adminProductos() {
  const prods = [...estado.datos.productos].sort(porNombre);
  if (!prods.length) return `<p class="vacio">Aún no hay productos.</p>${botonFlotante('nuevoProducto', '+ Producto')}`;
  const grupos = {};
  prods.forEach(p => (grupos[p.categoria || 'Sin categoría'] ||= []).push(p));
  return Object.keys(grupos).sort().map(g => `<div class="grupo">${esc(g)}</div>` + grupos[g].map(p => {
    const receta = (p.receta || []).map(r => { const i = ingrediente(r.ingredienteId); return i ? `${r.cantidad} ${i.unidad} ${esc(i.nombre)}` : ''; }).filter(Boolean).join(', ');
    const st = p.controlaStock ? `<span class="etiqueta ${prodBajo(p) ? 'bajo' : ''}">${p.stock || 0} un</span>` : '';
    return `<div class="tarjeta" onclick="app.editarProducto('${p.id}')">${p.foto ? `<img class="miniatura" src="${p.foto}" alt="">` : `<span class="miniatura">${ic('cafe', 24)}</span>`}<div class="info">
      <div class="titulo">${esc(p.nombre)}</div><div class="det">${pesos(p.precio)}${receta ? ' · ' + receta : ''}</div></div>${st}</div>`;
  }).join('')).join('') + botonFlotante('nuevoProducto', '+ Producto');
}

function adminIngredientes() {
  const ings = [...estado.datos.ingredientes].sort(porNombre);
  const lista = ings.length ? ings.map(i => `<div class="tarjeta" onclick="app.editarIngrediente('${i.id}')"><div class="info">
      <div class="titulo">${esc(i.nombre)}</div><div class="det">Mínimo: ${i.minimo || 0} ${i.unidad}</div></div>
      <span class="etiqueta ${stockBajo(i) ? 'bajo' : 'ok'}">${i.stock || 0} ${i.unidad}</span></div>`).join('')
    : '<p class="vacio">Aún no hay ingredientes. Agrega café, leche, azúcar, etc.</p>';
  return lista + botonFlotante('nuevoIngrediente', '+ Ingrediente');
}

function adminMesas() {
  const mesas = [...estado.datos.mesas].sort((a, b) => a.numero - b.numero);
  const lista = mesas.length ? mesas.map(m => `<div class="tarjeta" onclick="app.editarMesa('${m.id}')"><div class="info">
      <div class="titulo">Mesa ${m.numero}</div><div class="det">${m.capacidad ? m.capacidad + ' personas' : ''}</div></div></div>`).join('')
    : '<p class="vacio">Aún no hay mesas.</p>';
  return lista + botonFlotante('nuevaMesa', '+ Mesa');
}

function adminAjustes() {
  const a = ajustes();
  return `<div class="tarjeta" style="display:block">
    <label>Nombre de la cafetería</label><input id="ajNombre" value="${esc(a.nombre || '')}">
    <label>Propina sugerida (%)</label><input id="ajPropina" type="number" inputmode="decimal" value="${a.propina ?? 10}">
    <label>Logo</label>
    <div class="logoPrev">${a.logo ? `<img src="${a.logo}" alt="">` : ''}
      <button class="sec chico" onclick="document.getElementById('ajLogo').click()">${a.logo ? 'Cambiar logo' : 'Subir logo'}</button>
      ${a.logo ? '<button class="sec chico" onclick="app.quitarLogo()">Quitar</button>' : ''}
      <input id="ajLogo" type="file" accept="image/*" class="oculto" onchange="app.subirLogo(this)"></div>
    <label>Colores</label>
    <div class="temas">${Object.entries(TEMAS).map(([k, t]) =>
      `<button class="tema ${(a.tema || 'noche') === k ? 'activa' : ''}" onclick="app.elegirTema('${k}')">
        <i style="background:${t.fondo};border-color:${t.color}"></i>${t.nombre}</button>`).join('')}</div>
    <div class="acciones"><button onclick="app.guardarAjustes()">Guardar</button></div></div>
    <p class="det centro" style="color:var(--suave);font-size:13px">${db.modoFirebase ? 'Conectado a Firebase: los cambios se comparten con todos los celulares.' : 'Modo prueba (sin Firebase).'}</p>`;
}

const botonFlotante = (accion, texto) => `<button class="flotante" onclick="app.${accion}()">${texto}</button>`;

// Aplica el tema de colores y lo recuerda en el dispositivo para que abra sin parpadeo.
function aplicarTema(tema) {
  const t = TEMAS[tema] ? tema : 'noche';
  document.documentElement.dataset.tema = t;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', TEMAS[t].color);
  guardarPref('tema', t);
}

// Achica la imagen al tamaño máximo indicado y la devuelve como texto (data URL) para guardarla en la base de datos.
function achicarImagen(archivo, max = 256, tipo = 'image/png', calidad = 0.8) {
  return new Promise((ok, mal) => {
    const img = new Image(), url = URL.createObjectURL(archivo);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      const g = cv.getContext('2d');
      if (tipo === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); }
      g.drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url); ok(cv.toDataURL(tipo, calidad));
    };
    img.onerror = () => { URL.revokeObjectURL(url); mal(); };
    img.src = url;
  });
}

// ---------- Formularios ----------

function formProducto(p = {}) {
  estado.receta = (p.receta || []).map(r => ({ ...r }));
  estado.foto = p.foto || '';
  const cats = [...new Set(estado.datos.productos.map(x => x.categoria).filter(Boolean))];
  abrirModal(`<h2>${p.id ? 'Editar' : 'Nuevo'} producto</h2>
    <div class="fotoProd" id="fotoProd" onclick="document.getElementById('pFoto').click()"></div>
    <input id="pFoto" type="file" accept="image/*" class="oculto" onchange="app.subirFoto(this)">
    <label>Nombre</label><input id="pNombre" value="${esc(p.nombre || '')}" placeholder="Ej: Capuchino">
    <div class="fila"><div><label>Categoría</label><input id="pCat" list="cats" value="${esc(p.categoria || '')}" placeholder="Ej: Cafés">
      <datalist id="cats">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist></div>
      <div><label>Precio venta</label><input id="pPrecio" type="number" inputmode="numeric" value="${p.precio ?? ''}"></div></div>
    <label><input id="pControla" type="checkbox" style="width:auto" ${p.controlaStock ? 'checked' : ''} onchange="app.toggleStockProd()"> Contar unidades de este producto (ej: medialunas, bebidas)</label>
    <div id="pStockBox" class="fila ${p.controlaStock ? '' : 'oculto'}">
      <div><label>Unidades en stock</label><input id="pStock" type="number" inputmode="numeric" value="${p.stock ?? 0}"></div>
      <div><label>Avisar al llegar a</label><input id="pMin" type="number" inputmode="numeric" value="${p.minimo ?? 0}"></div></div>
    <label>Receta (ingredientes que descuenta cada venta)</label>
    <div id="recetaLista"></div>
    <button class="sec chico" onclick="app.agregarLineaReceta()">+ Ingrediente</button>
    <label>Preparación (la verá Cocina)</label><textarea id="pPrep" rows="3" placeholder="Opcional">${esc(p.preparacion || '')}</textarea>
    <div class="acciones">${p.id ? `<button class="peligro" onclick="app.borrar('productos','${p.id}')">Borrar</button>` : ''}
      <button class="sec" onclick="app.cerrarModal()">Cancelar</button>
      <button onclick="app.guardarProducto('${p.id || ''}')">Guardar</button></div>`);
  pintarReceta();
  pintarFoto();
}

function pintarFoto() {
  $('#fotoProd').innerHTML = estado.foto ? `<img src="${estado.foto}" alt=""><span>Cambiar foto</span>` : `<b>${ic('camara', 30)}</b><span>Agregar foto (opcional)</span>`;
}

function pintarReceta() {
  const ings = [...estado.datos.ingredientes].sort(porNombre);
  if (!ings.length) { $('#recetaLista').innerHTML = '<p class="det" style="color:var(--suave);font-size:14px">Primero crea ingredientes en la pestaña Ingredientes.</p>'; return; }
  $('#recetaLista').innerHTML = estado.receta.map((r, n) => `<div class="fila receta">
    <select onchange="app.lineaReceta(${n},'ingredienteId',this.value)">${ings.map(i =>
      `<option value="${i.id}" ${i.id === r.ingredienteId ? 'selected' : ''}>${esc(i.nombre)} (${i.unidad})</option>`).join('')}</select>
    <input class="fijo" style="width:90px" type="number" inputmode="decimal" placeholder="Cant." value="${r.cantidad ?? ''}" oninput="app.lineaReceta(${n},'cantidad',this.value)">
    <button class="sec chico fijo" onclick="app.quitarLineaReceta(${n})">${ic('menos', 16)}</button></div>`).join('');
}

function formIngrediente(i = {}) {
  abrirModal(`<h2>${i.id ? 'Editar' : 'Nuevo'} ingrediente</h2>
    <label>Nombre</label><input id="iNombre" value="${esc(i.nombre || '')}" placeholder="Ej: Café en grano">
    <label>Unidad</label><select id="iUnidad">${Object.entries(UNIDADES).map(([k, t]) =>
      `<option value="${k}" ${(i.unidad || 'g') === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
    <div class="fila"><div><label>Stock actual</label><input id="iStock" type="number" inputmode="decimal" value="${i.stock ?? 0}"></div>
      <div><label>Avisar al llegar a</label><input id="iMin" type="number" inputmode="decimal" value="${i.minimo ?? 0}"></div></div>
    <div class="acciones">${i.id ? `<button class="peligro" onclick="app.borrar('ingredientes','${i.id}')">Borrar</button>` : ''}
      <button class="sec" onclick="app.cerrarModal()">Cancelar</button>
      <button onclick="app.guardarIngrediente('${i.id || ''}')">Guardar</button></div>`);
}

function formMesa(m = {}) {
  const sig = m.numero ?? (Math.max(0, ...estado.datos.mesas.map(x => x.numero || 0)) + 1);
  abrirModal(`<h2>${m.id ? 'Editar' : 'Nueva'} mesa</h2>
    <div class="fila"><div><label>Número</label><input id="mNum" type="number" inputmode="numeric" value="${sig}"></div>
      <div><label>Capacidad</label><input id="mCap" type="number" inputmode="numeric" value="${m.capacidad ?? 4}"></div></div>
    <div class="acciones">${m.id ? `<button class="peligro" onclick="app.borrar('mesas','${m.id}')">Borrar</button>` : ''}
      <button class="sec" onclick="app.cerrarModal()">Cancelar</button>
      <button onclick="app.guardarMesa('${m.id || ''}')">Guardar</button></div>`);
}

// ---------- Acciones (usadas desde los botones) ----------

window.app = {
  cerrarModal,
  elegirRol(r) { estado.rol = r; guardarPref('rol', r); render(); },
  salir() { cuentas.acciones.cerrarSesion(); },
  pestana(p) { estado.pestana = p; render(); },

  nuevoProducto: () => formProducto(),
  editarProducto: id => formProducto(estado.datos.productos.find(p => p.id === id)),
  async subirFoto(input) {
    const f = input.files[0]; if (!f) return;
    try { estado.foto = await achicarImagen(f, 480, 'image/jpeg', 0.75); pintarFoto(); }
    catch { aviso('No se pudo leer la imagen'); }
  },
  vistaAdmin(v) { estado.adminVista = v; estado.mesero.mesaId = null; estado.caja.mesaId = null; render(); window.scrollTo(0, 0); },
  toggleStockProd() { $('#pStockBox').classList.toggle('oculto', !$('#pControla').checked); },
  agregarLineaReceta() {
    const primero = [...estado.datos.ingredientes].sort(porNombre)[0];
    if (!primero) { aviso('Primero crea ingredientes'); return; }
    estado.receta.push({ ingredienteId: primero.id, cantidad: '' }); pintarReceta();
  },
  lineaReceta(n, campo, valor) { estado.receta[n][campo] = valor; },
  quitarLineaReceta(n) { estado.receta.splice(n, 1); pintarReceta(); },
  async guardarProducto(id) {
    const nombre = $('#pNombre').value.trim();
    if (!nombre) { aviso('Falta el nombre'); return; }
    const datos = {
      nombre, categoria: $('#pCat').value.trim(), precio: num($('#pPrecio').value),
      controlaStock: $('#pControla').checked, stock: num($('#pStock').value), minimo: num($('#pMin').value),
      receta: estado.receta.filter(r => r.ingredienteId && num(r.cantidad) > 0).map(r => ({ ingredienteId: r.ingredienteId, cantidad: num(r.cantidad) })),
      preparacion: $('#pPrep').value.trim(),
      foto: estado.foto || ''
    };
    id ? await db.guardar('productos', id, datos) : await db.agregar('productos', datos);
    cerrarModal(); aviso('Producto guardado');
  },

  nuevoIngrediente: () => formIngrediente(),
  editarIngrediente: id => formIngrediente(estado.datos.ingredientes.find(i => i.id === id)),
  async guardarIngrediente(id) {
    const nombre = $('#iNombre').value.trim();
    if (!nombre) { aviso('Falta el nombre'); return; }
    const datos = { nombre, unidad: $('#iUnidad').value, stock: num($('#iStock').value), minimo: num($('#iMin').value) };
    id ? await db.guardar('ingredientes', id, datos) : await db.agregar('ingredientes', datos);
    cerrarModal(); aviso('Ingrediente guardado');
  },

  nuevaMesa: () => formMesa(),
  editarMesa: id => formMesa(estado.datos.mesas.find(m => m.id === id)),
  async guardarMesa(id) {
    const numero = Math.round(num($('#mNum').value));
    if (numero < 1) { aviso('Número inválido'); return; }
    if (estado.datos.mesas.some(m => m.numero === numero && m.id !== id)) { aviso(`La mesa ${numero} ya existe`); return; }
    const datos = { numero, capacidad: Math.round(num($('#mCap').value)) };
    id ? await db.guardar('mesas', id, datos) : await db.agregar('mesas', datos);
    cerrarModal(); aviso('Mesa guardada');
  },

  async borrar(col, id) {
    if (col === 'ingredientes' && estado.datos.productos.some(p => (p.receta || []).some(r => r.ingredienteId === id))) {
      aviso('Está en la receta de un producto'); return;
    }
    await db.borrar(col, id); cerrarModal(); aviso('Borrado');
  },

  async elegirTema(t) { aplicarTema(t); await db.guardar('ajustes', 'general', { tema: t }); render(); },
  async subirLogo(input) {
    const f = input.files[0]; if (!f) return;
    try { await db.guardar('ajustes', 'general', { logo: await achicarImagen(f) }); aviso('Logo guardado'); render(); }
    catch { aviso('No se pudo leer la imagen'); }
  },
  async quitarLogo() { await db.guardar('ajustes', 'general', { logo: '' }); render(); },

  async guardarAjustes() {
    const datos = { nombre: $('#ajNombre').value.trim(), propina: num($('#ajPropina').value) };
    await db.guardar('ajustes', 'general', datos); aviso('Ajustes guardados');
  }
};

const ayuda = crearAyuda({ estado, abrirModal, leerPref, guardarPref });
const cuentas = crearCuentas({ estado, db, render, aviso, esc, $, abrirModal, cerrarModal, leerPref, guardarPref, alListo: iniciarDatos });
window.app.cuentas = cuentas.acciones;
window.app.ayuda = sec => ayuda.abrir(sec);
window.app.instalar = () => instalar(abrirModal);
iniciarInstalar(() => { if (estado.cuentas?.pantalla !== 'app') render(); });
const mesero = crearMesero({ estado, db, render, aviso, esc, pesos, $, leerPref, guardarPref, abrirModal, cerrarModal, descontar: items => descontarStock(db, estado, items) });
const inv = crearInventario({ estado, db, render, aviso, esc, pesos, $, abrirModal, cerrarModal });
window.app.inv = inv.acciones;
const conta = crearContabilidad({ estado, db, render, aviso, esc, pesos, $, abrirModal, cerrarModal, ajustes });
window.app.conta = conta.acciones;
const pantallaMesero = mesero.pantalla;
window.app.mesero = mesero.acciones;
const cocina = crearCocina({ estado, db, render, esc, abrirModal });
const pantallaCocina = cocina.pantalla;
window.app.cocina = cocina.acciones;
const caja = crearCaja({ estado, db, render, aviso, esc, pesos, $, abrirModal, cerrarModal, ajustes });
const pantallaCaja = caja.pantalla;
window.app.caja = caja.acciones;

// Suena en caja cuando una mesa pide la cuenta.
function revisarCuentas(antes, ahora) {
  if (!estado.cargado) return;
  const enCaja = estado.rol === 'caja' || (estado.rol === 'admin' && estado.adminVista === 'caja');
  const prev = Object.fromEntries(antes.map(m => [m.id, m.cuenta]));
  const nueva = ahora.find(m => m.cuenta && !prev[m.id]);
  if (enCaja && nueva) { avisoSonoro(); aviso(`Mesa ${nueva.numero} pide la cuenta`); }
}

// Suena en cocina cuando llega una comanda nueva, y en el mesero cuando uno de sus pedidos queda listo.
function revisarAvisos(antes, ahora) {
  if (!estado.cargado) return;
  const prev = Object.fromEntries(antes.map(p => [p.id, p.estado]));
  const nuevos = ahora.filter(p => !prev[p.id] && p.estado === 'enviado');
  const listos = ahora.filter(p => p.estado === 'listo' && prev[p.id] && prev[p.id] !== 'listo' && p.mesero === estado.nombre());
  const enCocina = estado.rol === 'cocina' || (estado.rol === 'admin' && estado.adminVista === 'cocina');
  if (enCocina && nuevos.length) { avisoSonoro(); aviso(`Nueva comanda: mesa ${nuevos[0].mesaNumero}`); }
  if (estado.rol === 'mesero' && listos.length) { avisoSonoro(); aviso(`Pedido listo: mesa ${listos[0].mesaNumero}`); }
}

// Cerrar el formulario tocando fuera de él.
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') cerrarModal(); });

// ---------- Inicio ----------

aplicarTema(leerPref('tema'));

// Con la sesión lista: escucha los datos del local en tiempo real.
function iniciarDatos() {
  [...COLECCIONES, 'pedidos', 'ventas', 'compras', 'gastos', 'usuarios'].forEach(col => db.escuchar(col, filas => {
    if (col === 'pedidos') revisarAvisos(estado.datos.pedidos, filas);
    if (col === 'mesas') revisarCuentas(estado.datos.mesas, filas);
    estado.datos[col] = filas;
    // No redibujar mientras hay un formulario abierto, para no borrar lo que se está escribiendo.
    if ($('#modal').classList.contains('oculto') && !document.activeElement?.matches('input,textarea,select')) render();
  }, FILTROS[col]));
  render();
  setTimeout(() => { estado.cargado = true; }, 1500);
}

(async () => {
  try {
    await db.iniciar();
  } catch (e) {
    $('#vista').innerHTML = `<p class="vacio">No se pudo conectar con Firebase. Revisa internet o firebase-config.js.</p>`;
    return;
  }
  cuentas.arrancar();
  setTimeout(() => revisarActualizacion(abrirModal), 2500);
  // Actualiza los minutos de espera en cocina.
  setInterval(() => { if ((estado.rol === 'cocina' || estado.adminVista === 'cocina') && $('#modal').classList.contains('oculto')) render(); }, 30000);
  if (!window.Capacitor?.isNativePlatform?.() && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();

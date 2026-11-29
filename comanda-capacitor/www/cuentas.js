// Cuentas y locales: crear cafetería, ingresar con código, inicio de sesión (dueño con correo, trabajadores con usuario + PIN),
// equipo de trabajadores, licencia (prueba / pagado) y panel de la dueña de la app.
import { ic } from './iconos.js';
import { config } from './config.js';
import { botonInstalar } from './instalar.js';
import { compartirTexto } from './nativo.js';

const DIA = 86400000;
const ROLES_TXT = { mesero: 'Mesero', cocina: 'Cocina', caja: 'Caja', admin: 'Admin' };

export function crearCuentas({ estado, db, render, aviso, esc, $, abrirModal, cerrarModal, leerPref, guardarPref, alListo }) {
  const v = estado.cuentas = { pantalla: 'cargando', error: '' };
  const prefLocal = () => { try { return JSON.parse(leerPref('local')); } catch { return null; } };
  const esDuena = () => !!config.correoDuena && estado.sesion?.email === config.correoDuena.toLowerCase();
  const claveDe = (pin, codigo) => `${pin}-${codigo}`;
  const correoTrabajador = (usuario, codigo) => `${usuario}.${Date.now().toString(36)}.${codigo}@usuarios.cafeapp.cl`.toLowerCase();
  const usuarioDe = t => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16);
  const pinAzar = () => String(Math.floor(100000 + Math.random() * 900000));

  const MENSAJES = {
    'auth/email-already-in-use': 'Ese correo ya tiene una cuenta. Usa "Entrar con correo".',
    'auth/invalid-credential': 'Datos incorrectos.', 'auth/wrong-password': 'Datos incorrectos.', 'auth/user-not-found': 'Datos incorrectos.',
    'auth/invalid-email': 'El correo no es válido.', 'auth/weak-password': 'La contraseña debe tener al menos 6 caracteres.',
    'auth/too-many-requests': 'Demasiados intentos. Espera unos minutos.', 'auth/network-request-failed': 'Sin conexión a internet.'
  };
  const mensaje = e => MENSAJES[e?.code] || 'No se pudo completar. Revisa los datos e inténtalo de nuevo.';

  // ---------- Licencia ----------
  function licencia() {
    if (estado.usuario?.soporte) return { estado: 'soporte', vigente: true };
    const l = estado.local || {};
    if (l.activo === false) return { estado: 'suspendido', vigente: false };
    if (l.plan === 'pagado') return { estado: 'pagado', vigente: true };
    const dias = Math.ceil(((l.pruebaHasta || 0) - Date.now()) / DIA);
    return { estado: dias > 0 ? 'prueba' : 'vencido', vigente: dias > 0, dias };
  }

  function bandaLicencia() {
    const L = licencia();
    if (L.estado === 'soporte') return `<div class="banda soporte">${ic('admin', 16)} Modo soporte en <b>${esc(estado.local?.nombre || '')}</b>: los cambios afectan a este local.
      <a href="#" onclick="app.cuentas.salirSoporte();return false">Volver al panel</a></div>`;
    if (L.estado === 'pagado') return '';
    if (L.estado === 'prueba') return estado.rol === 'admin' && L.dias <= 30
      ? `<div class="banda prueba">${ic('reloj', 16)} Prueba gratis: te quedan <b>${L.dias} ${L.dias === 1 ? 'día' : 'días'}</b>. <a href="#" onclick="app.cuentas.avisoPago();return false">Activar versión final</a></div>` : '';
    return `<div class="banda bloqueo">${ic('alerta', 16)} ${L.estado === 'suspendido' ? 'Este local está suspendido.' : 'La prueba gratis terminó.'}
      ${estado.rol === 'admin' ? '<a href="#" onclick="app.cuentas.avisoPago();return false">Activar versión final</a>' : 'Pide al administrador activar la versión final.'}</div>`;
  }

  function avisoPago() {
    const L = licencia();
    if (!(estado.usuario?.roles || []).includes('admin')) {
      abrirModal(`<div class="centro"><span class="avatar">${ic('alerta', 34)}</span><h2>${L.estado === 'suspendido' ? 'Local suspendido' : 'La prueba gratis terminó'}</h2>
        <p style="color:var(--suave)">Pide al administrador del local que active la versión final.</p></div>
        <div class="acciones"><button onclick="app.cerrarModal()">Entendido</button></div>`);
      return;
    }
    abrirModal(`<div class="centro"><span class="avatar">${ic('caja', 34)}</span>
      <h2>${L.vigente ? 'Activa la versión final' : L.estado === 'suspendido' ? 'Local suspendido' : 'Tu prueba gratis terminó'}</h2>
      <p style="color:var(--suave)">${L.vigente ? `Te quedan ${L.dias} días de prueba. ` : 'Puedes seguir viendo y exportando tus datos, pero no registrar pedidos ni cambios. '}
      Con un <b>pago único</b>${config.precioTexto ? ` de <b>${esc(config.precioTexto)}</b>` : ''} liberas la versión final, sin mensualidades.</p></div>
      ${config.linkPago ? `<a class="boton grande" href="${esc(config.linkPago)}" target="_blank" rel="noopener">${ic('tarjeta', 20)} Pagar con Mercado Pago</a>`
        : '<p class="banda">El link de pago aún no está configurado.</p>'}
      <p style="color:var(--suave);font-size:13px;text-align:center">Al confirmarse el pago, tu local queda activo en todos los celulares. Indica tu código de local: <b>${esc(estado.local?.codigo || '')}</b></p>
      <div class="acciones"><button class="sec" onclick="app.cerrarModal()">Cerrar</button></div>`);
  }

  // ---------- Arranque ----------
  function arrancar() {
    const p = prefLocal();
    if (p) db.usarLocal(p.id);
    db.alCambiarSesion(async s => {
      estado.sesion = s;
      if (v.registrando) return;
      if (!s) { v.pantalla = prefLocal() ? 'login' : 'bienvenida'; render(); return; }
      try { await cargarSesion(); } catch (e) { console.warn(e); v.error = 'No se pudo cargar tu cuenta.'; await db.salir(); }
    });
  }

  // Con la sesión iniciada: ubica el local y los permisos del usuario.
  async function cargarSesion() {
    const s = estado.sesion;
    // La dueña de la app no tiene local: entra al Panel general (o a un local en modo soporte).
    if (esDuena()) {
      let sop = null; try { sop = JSON.parse(leerPref('soporte')); } catch {}
      if (!sop) { v.pantalla = 'panel'; render(); return; }
      db.usarLocal(sop.id);
      const l = await db.leer('/locales', sop.id);
      if (!l) { guardarPref('soporte', null); v.pantalla = 'panel'; render(); return; }
      estado.local = l; estado.usuario = { id: s.uid, nombre: 'Soporte', roles: ['admin'], soporte: true };
      db.escucharDoc('/locales', sop.id, x => { if (x) { estado.local = x; render(); } });
      estado.rol = 'admin'; v.pantalla = 'app'; alListo(); return;
    }
    let p = prefLocal();
    if (!p) {
      const propios = await db.buscar('/locales', 'duenoUid', s.uid);
      if (propios.length) { p = { id: propios[0].id, codigo: propios[0].codigo, nombre: propios[0].nombre }; guardarPref('local', JSON.stringify(p)); }
    }
    if (!p) { v.error = 'Esta cuenta no tiene una cafetería.'; await db.salir(); return; }
    db.usarLocal(p.id);
    const local = await db.leer('/locales', p.id);
    if (!local) { guardarPref('local', null); v.error = 'El local ya no existe.'; await db.salir(); return; }
    let usuario;
    if (local.duenoUid === s.uid) usuario = { id: s.uid, nombre: (await db.leer('privado', 'info'))?.nombreDueno || 'Admin', roles: ['admin'], dueno: true };
    else {
      usuario = await db.leer('usuarios', s.uid);
      if (!usuario || usuario.activo === false) { v.error = 'Tu usuario está desactivado.'; await db.salir(); return; }
    }
    estado.local = local; estado.usuario = usuario;
    db.escucharDoc('/locales', p.id, l => { if (l) { estado.local = l; render(); } });
    const roles = usuario.roles || [];
    estado.rol = roles.length === 1 ? roles[0] : (roles.includes(leerPref('rol')) ? leerPref('rol') : null);
    v.pantalla = 'app';
    alListo();
    if (!licencia().vigente) setTimeout(avisoPago, 600);
  }

  // ---------- Pantallas sin sesión ----------
  function pantalla() {
    const err = v.error ? `<div class="banda bloqueo">${esc(v.error)}</div>` : '';
    const prueba = db.modoFirebase ? '' : '<div class="banda">Modo prueba: todo se guarda solo en este navegador.</div>';
    const p = prefLocal();
    switch (v.pantalla) {
      case 'bienvenida': return `${prueba}<div class="portada"><span class="avatar grande">${ic('cafe', 46)}</span>
          <h2 class="marca">Comanda</h2><p>Mesas, comandas, caja, stock y contabilidad para tu cafetería.</p></div>${err}
        <div class="botones"><button class="grande" onclick="app.cuentas.ir('codigo')">${ic('usuario', 20)} Tengo un código de local</button>
          <button class="sec" onclick="app.cuentas.ir('registro')">${ic('mas', 18)} Crear mi cafetería (${config.diasPrueba} días gratis)</button>
          <button class="enlace" onclick="app.cuentas.ir('correo')">Soy dueño/a: entrar con correo</button>
          <button class="enlace" onclick="app.ayuda('entrar')">${ic('ayuda', 16)} ¿Cómo entro?</button></div>${botonInstalar()}`;
      case 'codigo': return `${volver('bienvenida')}<h2>Código del local</h2><p style="color:var(--suave)">Pídeselo al administrador. Solo se ingresa una vez en este celular.</p>${err}
        <input id="cuCodigo" placeholder="Ej: TOTO-4821" autocapitalize="characters" onkeydown="if(event.key==='Enter')app.cuentas.usarCodigo()">
        <button class="grande" style="margin-top:12px" onclick="app.cuentas.usarCodigo()">Continuar</button>`;
      case 'login': return `<div class="portada"><span class="avatar grande">${ic('cafe', 46)}</span><h2>${esc(p?.nombre || 'Cafetería')}</h2>
          <p>Local <b>${esc(p?.codigo || '')}</b></p></div>${err}
        <label>Usuario</label><input id="cuUsuario" autocapitalize="none" autocomplete="username" placeholder="Tu usuario">
        <label>PIN</label><input id="cuPin" type="password" inputmode="numeric" maxlength="6" autocomplete="current-password" placeholder="6 números" onkeydown="if(event.key==='Enter')app.cuentas.entrarPin()">
        <button class="grande" style="margin-top:14px" onclick="app.cuentas.entrarPin()">Entrar</button>
        <div class="botones" style="margin-top:10px"><button class="enlace" onclick="app.cuentas.ir('correo')">Soy dueño/a: entrar con correo</button>
          <button class="enlace" onclick="app.cuentas.cambiarLocal()">Usar otro local</button>
          <button class="enlace" onclick="app.ayuda('entrar')">${ic('ayuda', 16)} ¿Cómo entro?</button></div>${botonInstalar()}`;
      case 'correo': return `${volver(p ? 'login' : 'bienvenida')}<h2>Entrar con correo</h2>${err}
        <label>Correo</label><input id="cuEmail" type="email" autocomplete="email">
        <label>Contraseña</label><input id="cuClave" type="password" autocomplete="current-password" onkeydown="if(event.key==='Enter')app.cuentas.entrarCorreo()">
        <button class="grande" style="margin-top:14px" onclick="app.cuentas.entrarCorreo()">Entrar</button>
        <button class="enlace" style="margin-top:10px;width:100%" onclick="app.cuentas.recuperar()">Olvidé mi contraseña</button>`;
      case 'registro': return `${volver('bienvenida')}<h2>Crear mi cafetería</h2><p style="color:var(--suave)">${config.diasPrueba} días gratis con todas las funciones.</p>${err}
        <label>Nombre de la cafetería</label><input id="reLocal" placeholder="Ej: Café Toto">
        <label>Tu nombre</label><input id="reNombre" placeholder="Ej: Fernanda">
        <label>Correo</label><input id="reEmail" type="email" autocomplete="email">
        <label>Contraseña (mín. 6 caracteres)</label><input id="reClave" type="password" autocomplete="new-password">
        <button class="grande" style="margin-top:14px" onclick="app.cuentas.registrar()">Crear cafetería</button>`;
      case 'creado': return `<div class="portada"><span class="avatar grande ok">${ic('check', 46)}</span><h2>¡Listo!</h2>
          <p>Tu cafetería quedó creada. Este es su código:</p><div class="codigo">${esc(p?.codigo || '')}</div>
          <p style="color:var(--suave);font-size:13px">Tus trabajadores lo ingresan una vez en su celular. Después entran con el usuario y PIN que les crees en <b>Gestión &gt; Equipo</b>.</p></div>
        <button class="grande" onclick="app.cuentas.continuar()">Comenzar</button>`;
      case 'panel': escucharLocales(); return panelDuena();
      default: return '<p class="vacio">Cargando…</p>';
    }
  }
  const volver = a => `<button class="volver" onclick="app.cuentas.ir('${a}')">${ic('volver', 18)} Volver</button>`;

  // Pantalla para elegir rol cuando el usuario tiene más de uno.
  function pantallaRoles(iconoDe) {
    const roles = estado.usuario?.roles || [];
    return `<h2 class="centro">¿Con qué rol entras hoy?</h2><div class="roles">${roles.map(k =>
      `<button onclick="app.elegirRol('${k}')"><span>${iconoDe(k)}</span>${ROLES_TXT[k]}</button>`).join('')}</div>`;
  }

  // ---------- Equipo (Gestión) ----------
  function pantallaEquipo() {
    const us = estado.datos.usuarios.filter(u => !u.borrado).sort((a, b) => (b.activo !== false) - (a.activo !== false) || (a.nombre || '').localeCompare(b.nombre || '', 'es'));
    return `<div class="tarjeta"><span class="miniatura">${ic('usuario', 22)}</span><div class="info"><div class="titulo">Código del local</div>
        <div class="det">Se ingresa una vez en cada celular</div></div><b class="codigo chico">${esc(estado.local?.codigo || '')}</b></div>
      <div class="grupo">Trabajadores</div>
      ${us.length ? us.map(u => `<div class="tarjeta toque ${u.activo === false ? 'agotado' : ''}" onclick="app.cuentas.editar('${u.id}')">
          <span class="miniatura">${ic('usuario', 22)}</span><div class="info"><div class="titulo">${esc(u.nombre)}</div>
          <div class="det">@${esc(u.usuario)} · ${(u.roles || []).map(r => ROLES_TXT[r]).join(', ')}${u.activo === false ? ' · Desactivado' : ''}</div></div></div>`).join('')
        : '<p class="vacio">Aún no hay trabajadores. Crea uno para cada persona.</p>'}
      <button class="flotante" onclick="app.cuentas.nuevo()">${ic('mas', 18)} Trabajador</button>`;
  }

  function formTrabajador(u = {}) {
    const roles = u.roles || ['mesero'];
    abrirModal(`<h2>${u.id ? 'Editar' : 'Nuevo'} trabajador</h2>
      <label>Nombre</label><input id="tNombre" value="${esc(u.nombre || '')}" placeholder="Ej: Ana Pérez" ${u.id ? '' : 'oninput="app.cuentas.sugerirUsuario(this.value)"'}>
      <label>Usuario (para entrar)</label><input id="tUsuario" value="${esc(u.usuario || '')}" ${u.id ? 'disabled' : ''} autocapitalize="none" placeholder="Ej: ana">
      ${u.id ? '' : `<label>PIN (6 números)</label><input id="tPin" inputmode="numeric" maxlength="6" value="${pinAzar()}">`}
      <label>Roles</label><div class="opciones cuatro">${Object.entries(ROLES_TXT).map(([k, t]) =>
        `<label class="check"><input type="checkbox" value="${k}" class="tRol" ${roles.includes(k) ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>
      ${u.id ? `<div class="botones" style="margin-top:14px"><button class="sec" onclick="app.cuentas.nuevoPin('${u.id}')">${ic('reloj', 16)} Darle un PIN nuevo</button>
        <button class="sec" onclick="app.cuentas.activar('${u.id}', ${u.activo === false})">${u.activo === false ? 'Reactivar' : 'Desactivar'} usuario</button></div>` : ''}
      <div class="acciones"><button class="sec" onclick="app.cerrarModal()">Cancelar</button><button onclick="app.cuentas.guardar('${u.id || ''}')">Guardar</button></div>`);
  }

  function mostrarAcceso(nombre, usuario, pin) {
    abrirModal(`<div class="centro"><span class="avatar ok">${ic('check', 34)}</span><h2>Acceso de ${esc(nombre)}</h2>
      <p style="color:var(--suave)">Entrégale estos datos. El PIN no se vuelve a mostrar.</p></div>
      <div class="comanda"><div class="item"><span>Código del local</span><b>${esc(estado.local.codigo)}</b></div>
        <div class="item"><span>Usuario</span><b>${esc(usuario)}</b></div><div class="item"><span>PIN</span><b>${esc(pin)}</b></div></div>
      <div class="acciones"><button class="sec" onclick="app.cuentas.compartirAcceso('${esc(nombre)}','${esc(usuario)}','${esc(pin)}')">${ic('enviar', 16)} Compartir</button>
        <button onclick="app.cerrarModal()">Listo</button></div>`);
  }

  // ---------- Panel general (dueña de la app) ----------
  const fecha = ms => ms ? new Date(ms).toLocaleDateString('es-CL') : '';
  function estadoLocal(l) {
    if (l.activo === false) return ['Suspendido', 'bajo', 'suspendido'];
    if (l.plan === 'pagado') return ['Pagado', 'ok', 'pagado'];
    const d = Math.ceil(((l.pruebaHasta || 0) - Date.now()) / DIA);
    return d > 0 ? [`Prueba · ${d} ${d === 1 ? 'día' : 'días'}`, 'cuenta', 'prueba'] : ['Prueba vencida', 'bajo', 'vencido'];
  }

  function panelDuena() {
    if (v.detalle) return detalleLocal();
    const ls = [...(v.locales || [])].sort((a, b) => (b.creado || 0) - (a.creado || 0));
    const n = k => ls.filter(l => estadoLocal(l)[2] === k).length;
    return `<div class="titMesa"><h2>Panel general</h2><button class="salir ayudaBtn" onclick="app.ayuda()" aria-label="Ayuda">${ic('ayuda', 18)}</button><button class="salir" onclick="app.cuentas.cerrarSesion()">${ic('salir', 18)}<span>Salir</span></button></div>
      <div class="kpis cuatro"><div><small>Locales</small><b>${ls.length}</b></div><div><small>Pagados</small><b>${n('pagado')}</b></div>
        <div><small>En prueba</small><b>${n('prueba')}</b></div><div><small>Vencidos</small><b>${n('vencido') + n('suspendido')}</b></div></div>
      <div class="buscador">${ic('buscar', 18)}<input placeholder="Buscar por nombre o código" oninput="app.cuentas.filtrar(this.value)"></div>
      ${ls.length ? ls.map(l => { const [t, c] = estadoLocal(l); return `<div class="tarjeta toque local" data-n="${esc((l.nombre + ' ' + l.codigo).toLowerCase())}" onclick="app.cuentas.detalle('${l.id}')">
        <span class="miniatura">${ic('cafe', 22)}</span><div class="info"><div class="titulo">${esc(l.nombre)}</div>
        <div class="det">${esc(l.codigo)} · desde ${fecha(l.creado)}</div></div><span class="etiqueta ${c}">${t}</span></div>`; }).join('')
        : '<p class="vacio">Aún no hay cafeterías registradas.</p>'}`;
  }

  function detalleLocal() {
    const l = (v.locales || []).find(x => x.id === v.detalle);
    if (!l) { v.detalle = null; return panelDuena(); }
    const [t, c] = estadoLocal(l), d = v.det || {};
    const us = (d.usuarios || []).filter(u => !u.borrado).sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es'));
    return `<button class="volver" onclick="app.cuentas.detalle(null)">${ic('volver', 18)} Panel general</button>
      <div class="titMesa"><h2>${esc(l.nombre)}</h2><span class="etiqueta ${c}">${t}</span></div>
      <div class="comanda">
        <div class="item"><span>Código</span><b>${esc(l.codigo)}</b></div>
        <div class="item"><span>Registrado</span><span>${fecha(l.creado)}</span></div>
        ${l.plan !== 'pagado' ? `<div class="item"><span>Prueba hasta</span><span>${fecha(l.pruebaHasta)}</span></div>` : `<div class="item"><span>Pagado</span><span>${fecha(l.pagadoEn)}</span></div>`}
        <div class="item linea"><span>Dueño</span><b>${esc(d.info?.nombreDueno || '…')}</b></div>
        <div class="item"><span>Correo</span>${d.info?.email ? `<a href="mailto:${esc(d.info.email)}">${esc(d.info.email)}</a>` : '<span>…</span>'}</div></div>
      <div class="grupo">Licencia</div>
      <div class="botones"><div class="fila">${l.plan !== 'pagado' ? `<button onclick="app.cuentas.licencia('${l.id}','activar')">${ic('check', 16)} Activar</button>
          <button class="sec" onclick="app.cuentas.licencia('${l.id}','alargar')">+15 días</button>` : `<button class="sec" onclick="app.cuentas.licencia('${l.id}','aPrueba')">Volver a prueba</button>`}</div>
        <button class="sec" onclick="app.cuentas.licencia('${l.id}','${l.activo === false ? 'reactivar' : 'suspender'}')">${l.activo === false ? 'Reactivar local' : 'Suspender local'}</button></div>
      <div class="grupo">Soporte</div>
      <div class="botones"><button onclick="app.cuentas.soporte('${l.id}')">${ic('admin', 16)} Entrar al local en modo soporte</button>
        <div class="fila"><button class="sec" onclick="app.cuentas.renombrar('${l.id}')">Cambiar nombre</button>
          <button class="sec" onclick="app.cuentas.recuperarDueno()" ${d.info?.email ? '' : 'disabled'}>Recuperar clave del dueño</button></div></div>
      <div class="grupo">Trabajadores (${us.length})</div>
      ${us.length ? us.map(u => `<div class="tarjeta ${u.activo === false ? 'agotado' : ''}"><span class="miniatura">${ic('usuario', 20)}</span>
          <div class="info"><div class="titulo">${esc(u.nombre)}</div><div class="det">@${esc(u.usuario)} · ${(u.roles || []).map(r => ROLES_TXT[r]).join(', ')}${u.activo === false ? ' · Bloqueado' : ''}</div></div>
          <div class="der"><button class="sec chico" onclick="app.cuentas.bloquear('${u.id}', ${u.activo === false})">${u.activo === false ? 'Desbloquear' : 'Bloquear'}</button>
          <button class="sec chico" onclick="app.cuentas.nuevoPinPanel('${u.id}')">PIN nuevo</button></div></div>`).join('')
        : '<p class="vacio">Este local aún no crea trabajadores.</p>'}`;
  }

  function escucharLocales() {
    if (v.subLocales) return;
    v.subLocales = true;
    db.escuchar('/locales', filas => { v.locales = filas; if ($('#modal').classList.contains('oculto')) render(); });
  }

  // Operaciones sobre trabajadores; base '' = local actual, o '/locales/{id}/' desde el Panel general.
  async function pinNuevoEn(base, codigo, u) {
    const pin = pinAzar(), email = correoTrabajador(u.usuario, codigo);
    const uid = await db.crearCuentaTrabajador(email, claveDe(pin, codigo));
    const { id: _, ...datos } = u;
    await db.guardar(base + 'usuarios', uid, { ...datos, activo: true });
    await db.guardar(base + 'usuarios', u.id, { activo: false, reemplazadoPor: uid, borrado: true });
    await db.guardar(base + 'accesos', u.usuario, { email, activo: true });
    return pin;
  }
  async function activarEn(base, u, activo) {
    await db.guardar(base + 'usuarios', u.id, { activo });
    await db.guardar(base + 'accesos', u.usuario, { activo });
  }

  // ---------- Acciones ----------
  const ocupado = async (fn) => {
    if (v.ocupado) return; v.ocupado = true; v.error = '';
    document.querySelectorAll('#vista button.grande, #modal button').forEach(b => b.disabled = true);
    try { await fn(); } catch (e) { console.warn(e); v.error = mensaje(e); if (v.pantalla !== 'app') render(); else aviso(v.error); }
    finally { v.ocupado = false; document.querySelectorAll('#vista button, #modal button').forEach(b => b.disabled = false); }
  };

  const acciones = {
    ir(p) { v.pantalla = p; v.error = ''; render(); },
    avisoPago,
    usarCodigo: () => ocupado(async () => {
      const codigo = $('#cuCodigo').value.trim().toUpperCase();
      const c = codigo && await db.leer('/codigos', codigo);
      if (!c) { v.error = 'No encontramos ese código.'; render(); return; }
      const l = await db.leer('/locales', c.localId);
      guardarPref('local', JSON.stringify({ id: c.localId, codigo, nombre: l?.nombre || '' }));
      db.usarLocal(c.localId); v.pantalla = 'login'; render();
    }),
    cambiarLocal() { guardarPref('local', null); v.pantalla = 'bienvenida'; v.error = ''; render(); },
    entrarPin: () => ocupado(async () => {
      const p = prefLocal(), usuario = usuarioDe($('#cuUsuario').value), pin = $('#cuPin').value.trim();
      if (!usuario || pin.length !== 6) { v.error = 'Escribe tu usuario y tu PIN de 6 números.'; render(); return; }
      const acc = await db.leer('accesos', usuario);
      if (!acc || acc.activo === false) { v.error = 'Usuario o PIN incorrecto.'; render(); return; }
      try { await db.entrar(acc.email, claveDe(pin, p.codigo)); } catch { v.error = 'Usuario o PIN incorrecto.'; render(); return; }
      if (!db.modoFirebase) location.reload();
    }),
    entrarCorreo: () => ocupado(async () => {
      await db.entrar($('#cuEmail').value, $('#cuClave').value);
      if (!db.modoFirebase) location.reload();
    }),
    recuperar: () => ocupado(async () => {
      const email = $('#cuEmail').value.trim();
      if (!email) { v.error = 'Escribe tu correo arriba y vuelve a tocar "Olvidé mi contraseña".'; render(); return; }
      await db.recuperarClave(email); aviso('Te enviamos un correo para cambiar la contraseña');
    }),
    registrar: () => ocupado(async () => {
      const nombre = $('#reLocal').value.trim(), dueno = $('#reNombre').value.trim(), email = $('#reEmail').value.trim(), clave = $('#reClave').value;
      if (!nombre || !dueno || !email || clave.length < 6) { v.error = 'Completa todos los datos (contraseña de al menos 6 caracteres).'; render(); return; }
      v.registrando = true;
      let s;
      try { s = await db.crearCuenta(email, clave); } catch (e) { v.registrando = false; throw e; }
      // Código con la palabra más distintiva del nombre (sin "café", "restaurant", etc.) + 4 números.
      const comunes = ['cafe', 'cafeteria', 'coffee', 'restaurant', 'restaurante', 'bar', 'el', 'la', 'los', 'las', 'de', 'del', 'the', 'y'];
      const palabras = nombre.split(/\s+/).map(usuarioDe).filter(Boolean);
      const base = ((palabras.find(w => !comunes.includes(w)) || palabras[0] || 'local').toUpperCase().replace(/[^A-Z]/g, '') + 'XXXX').slice(0, 4);
      let codigo;
      for (let i = 0; i < 6; i++) { codigo = `${base}-${Math.floor(1000 + Math.random() * 9000)}`; if (!await db.leer('/codigos', codigo)) break; }
      const id = db.idNuevo('/locales'), ahora = Date.now();
      await db.guardar('/locales', id, { nombre, codigo, duenoUid: s.uid, plan: 'prueba', activo: true, creado: ahora, pruebaHasta: ahora + config.diasPrueba * DIA });
      await db.guardar('/codigos', codigo, { localId: id });
      db.usarLocal(id);
      await db.guardar('privado', 'info', { nombreDueno: dueno, email: s.email, creado: ahora });
      await db.guardar('ajustes', 'general', { nombre, tema: 'noche', propina: 10 });
      guardarPref('local', JSON.stringify({ id, codigo, nombre }));
      v.registrando = false; v.pantalla = 'creado'; render();
    }),
    continuar() { if (db.modoFirebase) cargarSesion(); else location.reload(); },
    async cerrarSesion() {
      if (estado.usuario?.soporte) { acciones.salirSoporte(); return; }
      guardarPref('rol', null); guardarPref('soporte', null); await db.salir(); location.reload();
    },

    nuevo: () => formTrabajador(),
    editar: id => formTrabajador(estado.datos.usuarios.find(u => u.id === id)),
    sugerirUsuario(t) { $('#tUsuario').value = usuarioDe(t.split(' ')[0] || ''); },
    guardar: id => ocupado(async () => {
      const nombre = $('#tNombre').value.trim(), roles = [...document.querySelectorAll('.tRol:checked')].map(x => x.value);
      if (!nombre || !roles.length) { aviso('Falta el nombre o al menos un rol'); return; }
      if (id) {
        await db.guardar('usuarios', id, { nombre, roles });
        cerrarModal(); aviso('Trabajador actualizado'); return;
      }
      const usuario = usuarioDe($('#tUsuario').value), pin = $('#tPin').value.trim();
      if (!usuario) { aviso('Falta el usuario'); return; }
      if (!/^\d{6}$/.test(pin)) { aviso('El PIN debe tener 6 números'); return; }
      if (await db.leer('accesos', usuario)) { aviso('Ese usuario ya existe'); return; }
      const email = correoTrabajador(usuario, estado.local.codigo);
      const uid = await db.crearCuentaTrabajador(email, claveDe(pin, estado.local.codigo));
      await db.guardar('usuarios', uid, { nombre, usuario, roles, activo: true, creado: Date.now() });
      await db.guardar('accesos', usuario, { email, activo: true });
      mostrarAcceso(nombre, usuario, pin);
    }),
    // Firebase no permite cambiar la clave de otra persona desde el celular: se crea una cuenta nueva y se desactiva la anterior.
    nuevoPin: id => ocupado(async () => {
      const u = estado.datos.usuarios.find(x => x.id === id);
      mostrarAcceso(u.nombre, u.usuario, await pinNuevoEn('', estado.local.codigo, u));
    }),
    activar: (id, activo) => ocupado(async () => {
      await activarEn('', estado.datos.usuarios.find(x => x.id === id), activo);
      cerrarModal(); aviso(activo ? 'Usuario reactivado' : 'Usuario desactivado');
    }),
    compartirAcceso(nombre, usuario, pin) {
      const t = `Acceso a ${estado.local.nombre}\nCódigo del local: ${estado.local.codigo}\nUsuario: ${usuario}\nPIN: ${pin}\n${config.urlWeb || location.origin + location.pathname}`;
      compartirTexto(t).then(r => { if (r === 'copiado') aviso('Datos copiados'); });
    },

    licencia: (id, accion) => ocupado(async () => {
      const l = v.locales.find(x => x.id === id), ahora = Date.now();
      const cambios = {
        activar: { plan: 'pagado', pagadoEn: ahora, activo: true },
        alargar: { pruebaHasta: Math.max(ahora, l.pruebaHasta || 0) + 15 * DIA },
        suspender: { activo: false }, reactivar: { activo: true },
        aPrueba: { plan: 'prueba', pruebaHasta: Math.max(ahora, l.pruebaHasta || 0) + 15 * DIA }
      }[accion];
      await db.guardar('/locales', id, cambios); aviso('Local actualizado');
    }),
    filtrar(t) {
      const q = t.trim().toLowerCase();
      document.querySelectorAll('.tarjeta.local').forEach(el => el.classList.toggle('oculto', !!q && !el.dataset.n.includes(q)));
    },
    async detalle(id) {
      v.detalle = id; v.subDet?.(); v.subDet = null; v.det = {};
      if (id) {
        v.subDet = db.escuchar(`/locales/${id}/usuarios`, filas => { v.det.usuarios = filas; render(); });
        db.leer(`/locales/${id}/privado`, 'info').then(i => { v.det.info = i || {}; render(); }).catch(() => {});
      }
      render(); window.scrollTo(0, 0);
    },
    renombrar(id) {
      const l = v.locales.find(x => x.id === id);
      abrirModal(`<h2>Cambiar nombre</h2><input id="nuevoNombre" value="${esc(l.nombre)}">
        <div class="acciones"><button class="sec" onclick="app.cerrarModal()">Cancelar</button><button onclick="app.cuentas.guardarNombre('${id}')">Guardar</button></div>`);
    },
    guardarNombre: id => ocupado(async () => {
      const nombre = $('#nuevoNombre').value.trim(); if (!nombre) return;
      await db.guardar('/locales', id, { nombre }); await db.guardar(`/locales/${id}/ajustes`, 'general', { nombre });
      cerrarModal(); aviso('Nombre actualizado');
    }),
    recuperarDueno: () => ocupado(async () => {
      await db.recuperarClave(v.det.info.email); aviso('Se envió el correo para cambiar la contraseña');
    }),
    bloquear: (uid, activo) => ocupado(async () => {
      await activarEn(`/locales/${v.detalle}/`, v.det.usuarios.find(u => u.id === uid), activo);
      aviso(activo ? 'Usuario desbloqueado' : 'Usuario bloqueado');
    }),
    nuevoPinPanel: uid => ocupado(async () => {
      const l = v.locales.find(x => x.id === v.detalle), u = v.det.usuarios.find(x => x.id === uid);
      const pin = await pinNuevoEn(`/locales/${l.id}/`, l.codigo, u);
      abrirModal(`<h2>PIN nuevo de ${esc(u.nombre)}</h2><div class="comanda"><div class="item"><span>Código del local</span><b>${esc(l.codigo)}</b></div>
        <div class="item"><span>Usuario</span><b>${esc(u.usuario)}</b></div><div class="item"><span>PIN</span><b>${pin}</b></div></div>
        <p style="color:var(--suave);font-size:13px">Envíaselo al trabajador o al dueño del local. No se vuelve a mostrar.</p>
        <div class="acciones"><button onclick="app.cerrarModal()">Listo</button></div>`);
    }),
    soporte(id) {
      const l = v.locales.find(x => x.id === id);
      guardarPref('soporte', JSON.stringify({ id, codigo: l.codigo, nombre: l.nombre })); location.reload();
    },
    salirSoporte() { guardarPref('soporte', null); location.reload(); }
  };

  const panel = () => { escucharLocales(); return panelDuena(); };
  return { arrancar, pantalla, pantallaRoles, pantallaEquipo, panel, bandaLicencia, licencia, esDuena, acciones };
}

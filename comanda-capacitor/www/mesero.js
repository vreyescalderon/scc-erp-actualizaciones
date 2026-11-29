// Rol Mesero: mesas con estado, toma de pedidos y envío de comandas a cocina.
import { ic } from './iconos.js';

export const ESTADO_PEDIDO = { enviado: 'Enviado', preparando: 'En preparación', listo: 'Listo', entregado: 'Entregado' };
const ESTADO_MESA = { libre: 'Libre', ocupada: 'Ocupada', listo: 'Pedido listo', cuenta: 'Cuenta pedida' };

export const pedidosDeMesa = (estado, mesaId) =>
  estado.datos.pedidos.filter(p => p.mesaId === mesaId).sort((a, b) => a.creado - b.creado);
export const totalPedido = p => p.items.reduce((t, i) => t + i.precio * i.cantidad, 0);
export const totalMesa = (estado, mesaId) => pedidosDeMesa(estado, mesaId).reduce((s, p) => s + totalPedido(p), 0);

export function estadoMesa(estado, m) {
  if (!m.abierta) return 'libre';
  if (m.cuenta) return 'cuenta';
  if (pedidosDeMesa(estado, m.id).some(p => p.estado === 'listo')) return 'listo';
  return 'ocupada';
}

export function crearMesero({ estado, db, render, aviso, esc, pesos, $, leerPref, guardarPref, abrirModal, cerrarModal, descontar }) {
  const v = estado.mesero = { mesaId: null, tomando: false, carrito: [], cat: '' };
  const mesa = () => estado.datos.mesas.find(m => m.id === v.mesaId);
  const producto = id => estado.datos.productos.find(p => p.id === id);
  const enCarrito = id => v.carrito.find(c => c.productoId === id);
  const hora = ms => new Date(ms).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });

  function pantalla() {
    if (v.mesaId && !mesa()) v.mesaId = null;
    if (!v.mesaId) return vistaMesas();
    return v.tomando ? vistaCarta() : vistaMesa();
  }


  function vistaMesas() {
    const mesas = [...estado.datos.mesas].sort((a, b) => a.numero - b.numero);
    if (!mesas.length) return '<p class="vacio">Aún no hay mesas. Créalas en Admin.</p>';
    return `<div class="leyenda">
        <span><i></i>Libre</span><span><i style="border-color:var(--cafe)"></i>Ocupada</span>
        <span><i style="border-color:var(--ok)"></i>Pedido listo</span><span><i style="border-color:var(--ambar)"></i>Cuenta pedida</span></div>
      <div class="mesas">${mesas.map(m => {
        const e = estadoMesa(estado, m);
        const extra = e === 'libre' ? (m.capacidad ? m.capacidad + ' pers.' : '') : pesos(totalMesa(estado, m.id));
        return `<div class="mesa ${e}" onclick="app.mesero.abrirMesa('${m.id}')"><b>${m.numero}</b><small>${extra}</small>
          <span class="est">${e === 'libre' ? '' : esc(m.mesero || '')}${e === 'listo' || e === 'cuenta' ? ' · ' + ESTADO_MESA[e] : ''}</span></div>`;
      }).join('')}</div>`;
  }

  function vistaMesa() {
    const m = mesa(), peds = pedidosDeMesa(estado, m.id);
    const lista = peds.length ? peds.map(p => `<div class="comanda">
        <div class="cab"><span>${hora(p.creado)} · ${esc(p.mesero || '')}</span><span class="etiqueta ${p.estado}">${ESTADO_PEDIDO[p.estado]}</span></div>
        ${p.items.map(i => `<div class="item"><span>${i.cantidad} × ${esc(i.nombre)}${i.nota ? `<div class="nota">${esc(i.nota)}</div>` : ''}</span><span>${pesos(i.precio * i.cantidad)}</span></div>`).join('')}
        ${p.estado === 'listo' ? `<button class="chico" style="margin-top:8px;background:var(--ok)" onclick="app.mesero.entregado('${p.id}')">Marcar entregado</button>` : ''}
      </div>`).join('') : '<p class="vacio">Mesa sin pedidos.</p>';
    return `<button class="volver" onclick="app.mesero.volver()">${ic('volver', 18)} Mesas</button>
      <div class="titMesa"><h2>Mesa ${m.numero}</h2>${m.cuenta ? '<span class="etiqueta" style="background:var(--ambar);color:#fff">Cuenta pedida</span>' : ''}</div>
      ${lista}
      ${peds.length ? `<div class="total"><span>Total</span><span>${pesos(totalMesa(estado, m.id))}</span></div>` : ''}
      <div class="botones">
        <button onclick="app.mesero.tomar()">${ic('mas', 18)} ${peds.length ? 'Agregar pedido' : 'Tomar pedido'}</button>
        ${peds.length && !m.cuenta ? '<button class="sec" onclick="app.mesero.pedirCuenta()">Pedir cuenta a caja</button>' : ''}
        ${m.cuenta ? '<button class="sec" onclick="app.mesero.anularCuenta()">Anular pedido de cuenta</button>' : ''}
        ${m.abierta && !peds.length ? '<button class="sec" onclick="app.mesero.liberar()">Liberar mesa</button>' : ''}
      </div>`;
  }

  function vistaCarta() {
    const m = mesa();
    const prods = [...estado.datos.productos].sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es'));
    const cats = [...new Set(prods.map(p => p.categoria || 'Sin categoría'))].sort();
    if (v.cat && !cats.includes(v.cat)) v.cat = '';
    v.cats = cats;
    const visibles = prods.filter(p => !v.cat || (p.categoria || 'Sin categoría') === v.cat);
    const n = v.carrito.reduce((s, c) => s + c.cantidad, 0);
    const total = v.carrito.reduce((s, c) => s + (producto(c.productoId)?.precio || 0) * c.cantidad, 0);
    return `<button class="volver" onclick="app.mesero.cancelarToma()">${ic('volver', 18)} Mesa ${m.numero}</button>
      <div class="buscador">${ic('buscar', 18)}<input placeholder="Buscar producto" oninput="app.mesero.buscar(this.value)"></div>
      <div class="chips"><button class="${v.cat ? '' : 'activa'}" onclick="app.mesero.categoria(-1)">Todos</button>
        ${cats.map((c, k) => `<button class="${v.cat === c ? 'activa' : ''}" onclick="app.mesero.categoria(${k})">${esc(c)}</button>`).join('')}</div>
      ${visibles.length ? `<div class="carta">${visibles.map(p => {
        const agot = p.controlaStock && (p.stock || 0) <= 0, c = enCarrito(p.id);
        return `<div class="plato ${agot ? 'agotado' : ''} ${c ? 'elegido' : ''}" data-n="${esc((p.nombre || '').toLowerCase())}">
          <div class="foto" ${agot ? '' : `onclick="app.mesero.sumar('${p.id}',1)"`}>${p.foto ? `<img src="${p.foto}" alt="">` : `<span>${ic('cafe', 44)}</span>`}
            ${c ? `<em>${c.cantidad}</em>` : ''}</div>
          <div class="nombre">${esc(p.nombre)}</div>
          <div class="pie"><b>${agot ? 'Agotado' : pesos(p.precio)}</b>
          ${agot ? '' : `<div class="cant">${c ? `<button class="sec" onclick="app.mesero.sumar('${p.id}',-1)">${ic('menos', 16)}</button>` : ''}
            <button onclick="app.mesero.sumar('${p.id}',1)">${ic('mas', 16)}</button></div>`}</div></div>`;
      }).join('')}</div>` : '<p class="vacio">No hay productos. Créalos en Admin.</p>'}
      ${n ? `<div class="barraInf"><div class="info"><b>${n} ${n === 1 ? 'producto' : 'productos'}</b><br>${pesos(total)}</div>
        <button onclick="app.mesero.revisar()">${ic('enviar', 16)} Revisar y enviar</button></div>` : ''}`;
  }

  function pintarRevision() {
    abrirModal(`<h2>Comanda mesa ${mesa().numero}</h2>
      ${v.carrito.map((c, k) => `<div class="comanda"><div class="item"><b>${c.cantidad} × ${esc(producto(c.productoId)?.nombre)}</b>
          <span>${pesos((producto(c.productoId)?.precio || 0) * c.cantidad)}</span></div>
        <input placeholder="Nota (ej: sin azúcar, leche vegetal)" value="${esc(c.nota || '')}" oninput="app.mesero.nota(${k},this.value)"></div>`).join('')}
      <div class="acciones"><button class="sec" onclick="app.cerrarModal()">Seguir agregando</button>
        <button onclick="app.mesero.enviar()">Enviar a cocina</button></div>`);
  }

  const acciones = {
    abrirMesa(id) { v.mesaId = id; v.tomando = false; render(); },
    volver() { v.mesaId = null; render(); },
    tomar() { v.tomando = true; v.carrito = []; render(); },
    cancelarToma() {
      if (v.carrito.length) { abrirModal(`<h2>¿Descartar el pedido?</h2><p>Los productos elegidos no se enviaron.</p>
        <div class="acciones"><button class="sec" onclick="app.cerrarModal()">Seguir</button>
        <button class="peligro" onclick="app.mesero.descartar()">Descartar</button></div>`); return; }
      v.tomando = false; render();
    },
    descartar() { v.carrito = []; v.tomando = false; cerrarModal(); },
    // Filtra la carta en pantalla sin redibujar (para no perder el teclado).
    buscar(t) {
      const q = t.trim().toLowerCase();
      document.querySelectorAll('.plato').forEach(el => el.classList.toggle('oculto', !!q && !el.dataset.n.includes(q)));
    },
    categoria(k) { v.cat = k < 0 ? '' : v.cats[k]; render(); },
    sumar(id, d) {
      let c = enCarrito(id);
      if (!c) { c = { productoId: id, cantidad: 0, nota: '' }; v.carrito.push(c); }
      c.cantidad += d;
      if (c.cantidad <= 0) v.carrito = v.carrito.filter(x => x !== c);
      render();
    },
    revisar: pintarRevision,
    nota(k, t) { v.carrito[k].nota = t; },
    async enviar() {
      const m = mesa(), quien = estado.nombre();
      const items = v.carrito.map(c => {
        const p = producto(c.productoId);
        return { productoId: c.productoId, nombre: p?.nombre || '', precio: p?.precio || 0, cantidad: c.cantidad, nota: (c.nota || '').trim() };
      });
      await db.agregar('pedidos', { mesaId: m.id, mesaNumero: m.numero, mesero: quien, items, estado: 'enviado', activo: true, creado: Date.now() });
      await descontar(items);
      await db.guardar('mesas', m.id, { abierta: true, cuenta: false, mesero: m.abierta ? (m.mesero || quien) : quien });
      v.carrito = []; v.tomando = false; cerrarModal(); aviso('Comanda enviada a cocina');
    },
    async entregado(id) { await db.guardar('pedidos', id, { estado: 'entregado' }); },
    async pedirCuenta() { await db.guardar('mesas', v.mesaId, { cuenta: true }); aviso('Cuenta pedida a caja'); },
    async anularCuenta() { await db.guardar('mesas', v.mesaId, { cuenta: false }); },
    async liberar() { await db.guardar('mesas', v.mesaId, { abierta: false, cuenta: false, mesero: '' }); v.mesaId = null; render(); }
  };

  return { pantalla, acciones };
}

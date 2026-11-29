// Rol Caja: cobra mesas (propina y medio de pago), libera la mesa y registra la venta.
import { ic } from './iconos.js';
import { pedidosDeMesa, totalMesa, estadoMesa } from './mesero.js';

export const MEDIOS = {
  efectivo: ['Efectivo', 'billete'], debito: ['Débito', 'tarjeta'],
  credito: ['Crédito', 'tarjeta'], transferencia: ['Transferencia', 'transferencia']
};

// Fecha local en formato AAAA-MM-DD (para agrupar ventas por día y mes).
export function hoyTexto(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function crearCaja({ estado, db, render, aviso, esc, pesos, $, abrirModal, cerrarModal, ajustes }) {
  const v = estado.caja = { pestana: 'cobrar', mesaId: null, propina: 'sugerida', propinaLibre: 0, medio: 'efectivo', recibe: 0 };
  const mesa = () => estado.datos.mesas.find(m => m.id === v.mesaId);
  const hora = ms => new Date(ms).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
  const num = x => { const n = parseFloat(String(x).replace(/\./g, '').replace(',', '.')); return isNaN(n) ? 0 : n; };

  // Junta los productos de todas las comandas de la mesa en una sola lista.
  function detalle(mesaId) {
    const mapa = {};
    pedidosDeMesa(estado, mesaId).forEach(p => p.items.forEach(i => {
      const k = i.productoId + '|' + i.precio;
      (mapa[k] ||= { productoId: i.productoId, nombre: i.nombre, precio: i.precio, cantidad: 0 }).cantidad += i.cantidad;
    }));
    return Object.values(mapa);
  }

  function montoPropina(sub) {
    if (v.propina === 'no') return 0;
    if (v.propina === 'libre') return Math.round(v.propinaLibre);
    return Math.round(sub * (ajustes().propina ?? 10) / 100);
  }

  function pantalla() {
    if (v.mesaId && !mesa()?.abierta) v.mesaId = null;
    return v.mesaId ? vistaCobro() : vistaLista();
  }

  function vistaLista() {
    const abiertas = estado.datos.mesas.filter(m => m.abierta)
      .sort((a, b) => (b.cuenta ? 1 : 0) - (a.cuenta ? 1 : 0) || a.numero - b.numero);
    const ventas = [...estado.datos.ventas].sort((a, b) => b.fecha - a.fecha);
    const tabs = `<div class="pestanas">
      <button class="${v.pestana === 'cobrar' ? 'activa' : ''}" onclick="app.caja.pestana('cobrar')">Por cobrar (${abiertas.filter(m => m.cuenta).length})</button>
      <button class="${v.pestana === 'hoy' ? 'activa' : ''}" onclick="app.caja.pestana('hoy')">Ventas de hoy</button></div>`;
    if (v.pestana === 'hoy') return tabs + resumenHoy(ventas);
    return tabs + (abiertas.length ? abiertas.map(m => {
      const e = estadoMesa(estado, m);
      return `<div class="tarjeta toque ${m.cuenta ? 'resalta' : ''}" onclick="app.caja.abrir('${m.id}')">
        <div class="numMesa">${m.numero}</div>
        <div class="info"><div class="titulo">Mesa ${m.numero}</div><div class="det">${esc(m.mesero || '')}</div></div>
        <div class="der"><b>${pesos(totalMesa(estado, m.id))}</b>
        <span class="etiqueta ${m.cuenta ? 'cuenta' : ''}">${m.cuenta ? 'Pide cuenta' : e === 'listo' ? 'Pedido listo' : 'En consumo'}</span></div></div>`;
    }).join('') : '<p class="vacio">No hay mesas abiertas.</p>');
  }

  function resumenHoy(ventas) {
    const total = ventas.reduce((s, x) => s + x.subtotal, 0), prop = ventas.reduce((s, x) => s + x.propina, 0);
    const porMedio = Object.keys(MEDIOS).map(k => [k, ventas.filter(x => x.medio === k).reduce((s, x) => s + x.total, 0)]).filter(x => x[1]);
    return `<div class="kpis"><div><small>Ventas</small><b>${pesos(total)}</b></div><div><small>Propinas</small><b>${pesos(prop)}</b></div>
        <div><small>Mesas</small><b>${ventas.length}</b></div></div>
      ${porMedio.length ? `<div class="comanda">${porMedio.map(([k, t]) => `<div class="item"><span>${ic(MEDIOS[k][1], 16)} ${MEDIOS[k][0]}</span><b>${pesos(t)}</b></div>`).join('')}</div>` : ''}
      <div class="grupo">Detalle</div>
      ${ventas.length ? ventas.map(x => `<div class="tarjeta"><div class="numMesa">${x.mesaNumero}</div>
        <div class="info"><div class="titulo">${pesos(x.total)}</div><div class="det">${hora(x.fecha)} · ${MEDIOS[x.medio]?.[0] || ''}${x.cajero ? ' · ' + esc(x.cajero) : ''}${x.propina ? ' · propina ' + pesos(x.propina) : ''}</div></div></div>`).join('')
        : '<p class="vacio">Aún no hay ventas hoy.</p>'}`;
  }

  function vistaCobro() {
    const m = mesa(), items = detalle(m.id), sub = items.reduce((s, i) => s + i.precio * i.cantidad, 0);
    const prop = montoPropina(sub), total = sub + prop, pct = ajustes().propina ?? 10;
    const enCocina = pedidosDeMesa(estado, m.id).some(p => p.estado === 'enviado' || p.estado === 'preparando');
    const vuelto = v.recibe - total;
    return `<button class="volver" onclick="app.caja.volver()">${ic('volver', 18)} Caja</button>
      <div class="titMesa"><h2>Mesa ${m.numero}</h2><span class="det" style="color:var(--suave)">${esc(m.mesero || '')}</span></div>
      ${enCocina ? `<div class="banda">${ic('alerta', 16)} Hay pedidos de esta mesa que aún están en cocina.</div>` : ''}
      <div class="comanda">${items.map(i => `<div class="item"><span>${i.cantidad} × ${esc(i.nombre)}</span><span>${pesos(i.precio * i.cantidad)}</span></div>`).join('')}
        <div class="item linea"><span>Subtotal</span><b>${pesos(sub)}</b></div></div>
      <div class="grupo">Propina</div>
      <div class="opciones">
        <button class="${v.propina === 'sugerida' ? 'activa' : ''}" onclick="app.caja.propina('sugerida')">${pct}%<small>${pesos(Math.round(sub * pct / 100))}</small></button>
        <button class="${v.propina === 'libre' ? 'activa' : ''}" onclick="app.caja.propina('libre')">Otro<small>monto</small></button>
        <button class="${v.propina === 'no' ? 'activa' : ''}" onclick="app.caja.propina('no')">Sin<small>propina</small></button></div>
      ${v.propina === 'libre' ? `<input type="number" inputmode="numeric" placeholder="Monto propina" value="${v.propinaLibre || ''}" oninput="app.caja.propinaLibre(this.value)" style="margin-top:8px">` : ''}
      <div class="grupo">Medio de pago</div>
      <div class="opciones cuatro">${Object.entries(MEDIOS).map(([k, [t, i]]) =>
        `<button class="${v.medio === k ? 'activa' : ''}" onclick="app.caja.medio('${k}')">${ic(i, 20)}<small>${t}</small></button>`).join('')}</div>
      ${v.medio === 'efectivo' ? `<label>Recibe</label><input type="number" inputmode="numeric" placeholder="Monto entregado" value="${v.recibe || ''}" oninput="app.caja.recibe(this.value)">
        <div id="vuelto">${htmlVuelto(vuelto)}</div>` : ''}
      <div class="total"><span>Total</span><span id="totalCaja">${pesos(total)}</span></div>
      <button class="grande" onclick="app.caja.confirmar()">${ic('check', 20)} Cobrar <span id="btnTotal">${pesos(total)}</span></button>`;
  }

  const htmlVuelto = d => v.recibe ? `<div class="item vuelto ${d < 0 ? 'falta' : ''}"><span>${d < 0 ? 'Falta' : 'Vuelto'}</span><b>${pesos(Math.abs(d))}</b></div>` : '';

  // Recalcula total y vuelto mientras se escribe, sin redibujar la pantalla.
  function actualizar() {
    const sub = detalle(v.mesaId).reduce((s, i) => s + i.precio * i.cantidad, 0), total = sub + montoPropina(sub);
    $('#totalCaja').textContent = pesos(total); $('#btnTotal').textContent = pesos(total);
    if ($('#vuelto')) $('#vuelto').innerHTML = htmlVuelto(v.recibe - total);
  }

  const acciones = {
    pestana(p) { v.pestana = p; render(); },
    abrir(id) { Object.assign(v, { mesaId: id, propina: 'sugerida', propinaLibre: 0, medio: 'efectivo', recibe: 0 }); render(); window.scrollTo(0, 0); },
    volver() { v.mesaId = null; render(); },
    propina(t) { v.propina = t; render(); },
    propinaLibre(x) { v.propinaLibre = num(x); actualizar(); },
    medio(k) { v.medio = k; render(); },
    recibe(x) { v.recibe = num(x); actualizar(); },
    confirmar() {
      const m = mesa(), sub = detalle(m.id).reduce((s, i) => s + i.precio * i.cantidad, 0), prop = montoPropina(sub);
      abrirModal(`<h2>¿Cobrar mesa ${m.numero}?</h2>
        <div class="comanda"><div class="item"><span>Subtotal</span><span>${pesos(sub)}</span></div>
        <div class="item"><span>Propina</span><span>${pesos(prop)}</span></div>
        <div class="item"><span>Medio de pago</span><span>${MEDIOS[v.medio][0]}</span></div>
        <div class="item linea"><b>Total</b><b>${pesos(sub + prop)}</b></div></div>
        <div class="acciones"><button class="sec" onclick="app.cerrarModal()">Volver</button><button onclick="app.caja.cobrar()">Cobrar</button></div>`);
    },
    async cobrar() {
      const m = mesa(), items = detalle(m.id), sub = items.reduce((s, i) => s + i.precio * i.cantidad, 0), prop = montoPropina(sub);
      const ahora = new Date(), dia = hoyTexto(ahora);
      const ventaId = await db.agregar('ventas', {
        mesaId: m.id, mesaNumero: m.numero, mesero: m.mesero || '', items, subtotal: sub, propina: prop, total: sub + prop,
        medio: v.medio, cajero: estado.nombre(), fecha: ahora.getTime(), dia, mes: dia.slice(0, 7)
      });
      await Promise.all(pedidosDeMesa(estado, m.id).map(p => db.guardar('pedidos', p.id, { activo: false, ventaId })));
      await db.guardar('mesas', m.id, { abierta: false, cuenta: false, mesero: '' });
      v.mesaId = null; cerrarModal(); aviso(`Mesa ${m.numero} cobrada`);
    }
  };

  return { pantalla, acciones };
}

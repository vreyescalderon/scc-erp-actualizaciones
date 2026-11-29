// Rol Cocina: recibe comandas, muestra recetas y marca pedidos en preparación / listos.
import { ESTADO_PEDIDO } from './mesero.js';
import { ic } from './iconos.js';

export function crearCocina({ estado, db, render, esc, abrirModal }) {
  const v = estado.cocina = { pestana: 'pendientes' };
  const hora = ms => new Date(ms).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
  const minutos = ms => Math.floor((Date.now() - ms) / 60000);

  function pantalla() {
    const peds = estado.datos.pedidos;
    const pend = peds.filter(p => p.estado === 'enviado' || p.estado === 'preparando').sort((a, b) => a.creado - b.creado);
    const listos = peds.filter(p => p.estado === 'listo').sort((a, b) => (b.listoEn || 0) - (a.listoEn || 0));
    const lista = v.pestana === 'pendientes' ? pend : listos;
    return `<div class="leyenda"><span><i style="background:#2e9e5b"></i>&lt;15 min</span><span><i style="background:#e6b800"></i>15–20</span>
        <span><i style="background:#f07b1f"></i>20–25</span><span><i style="background:#d93636"></i>+25</span></div>
      <div class="pestanas">
        <button class="${v.pestana === 'pendientes' ? 'activa' : ''}" onclick="app.cocina.pestana('pendientes')">Pendientes (${pend.length})</button>
        <button class="${v.pestana === 'listos' ? 'activa' : ''}" onclick="app.cocina.pestana('listos')">Listos (${listos.length})</button></div>
      ${lista.length ? lista.map(tarjeta).join('') : `<p class="vacio">${v.pestana === 'pendientes' ? 'Sin comandas pendientes' : 'No hay pedidos listos sin entregar.'}</p>`}`;
  }

  function tarjeta(p) {
    const min = minutos(p.creado);
    const nivel = p.estado === 'listo' ? 'hecho' : min < 15 ? 'verde' : min < 20 ? 'amarillo' : min < 25 ? 'naranjo' : 'rojo';
    const boton = p.estado === 'enviado' ? `<button class="sec" onclick="app.cocina.estado('${p.id}','preparando')">Empezar</button>`
      : p.estado === 'preparando' ? `<button style="background:var(--ok)" onclick="app.cocina.estado('${p.id}','listo')">${ic('check', 18)} Listo</button>`
      : `<button class="sec chico" onclick="app.cocina.estado('${p.id}','preparando')">Volver a pendientes</button>`;
    return `<div class="comanda cocina t-${nivel}">
      <div class="cab"><span><b class="mesaGrande">Mesa ${p.mesaNumero}</b> · ${esc(p.mesero || '')}</span>
        <span class="etiqueta ${p.estado}">${ESTADO_PEDIDO[p.estado]}</span></div>
      <div class="tiempo"><span class="reloj">${ic('reloj', 14)} ${min} min</span><span>${p.cocinero ? 'Prepara ' + esc(p.cocinero) + ' · ' : ''}${hora(p.creado)}</span></div>
      ${p.items.map((i, k) => `<div class="item toque" onclick="app.cocina.receta('${p.id}',${k})">
        <span><b>${i.cantidad} ×</b> ${esc(i.nombre)}${i.nota ? `<div class="nota">${esc(i.nota)}</div>` : ''}</span><span class="verReceta">${ic('receta', 14)} Receta</span></div>`).join('')}
      <div class="acciones" style="margin-top:10px">${boton}</div></div>`;
  }

  function receta(pedidoId, k) {
    const ped = estado.datos.pedidos.find(p => p.id === pedidoId), it = ped?.items[k];
    if (!it) return;
    const prod = estado.datos.productos.find(p => p.id === it.productoId);
    const lineas = (prod?.receta || []).map(r => {
      const ing = estado.datos.ingredientes.find(i => i.id === r.ingredienteId);
      return ing ? `<div class="item"><span>${esc(ing.nombre)}</span><span>${+(r.cantidad * it.cantidad).toFixed(1)} ${ing.unidad}</span></div>` : '';
    }).join('');
    abrirModal(`<h2>${it.cantidad} × ${esc(it.nombre)}</h2>
      ${it.nota ? `<p class="nota" style="font-size:16px">Nota: ${esc(it.nota)}</p>` : ''}
      <div class="grupo">Ingredientes${it.cantidad > 1 ? ` (para ${it.cantidad})` : ''}</div>
      ${lineas ? `<div class="comanda">${lineas}</div>` : '<p class="vacio">Sin receta cargada.</p>'}
      ${prod?.preparacion ? `<div class="grupo">Preparación</div><div class="comanda" style="white-space:pre-wrap">${esc(prod.preparacion)}</div>` : ''}
      <div class="acciones"><button onclick="app.cerrarModal()">Cerrar</button></div>`);
  }

  const acciones = {
    pestana(p) { v.pestana = p; render(); },
    receta,
    async estado(id, e) {
      const datos = { estado: e, cocinero: estado.nombre() };
      if (e === 'listo') datos.listoEn = Date.now();
      await db.guardar('pedidos', id, datos);
    }
  };

  return { pantalla, acciones };
}

// Sonido corto y vibración para avisar (comanda nueva en cocina, pedido listo para el mesero).
export function avisoSonoro() {
  try {
    const ac = avisoSonoro.ac ||= new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.18].forEach(t => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(ac.destination);
      g.gain.setValueAtTime(0.25, ac.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + t + 0.15);
      o.start(ac.currentTime + t); o.stop(ac.currentTime + t + 0.16);
    });
  } catch {}
  try { navigator.vibrate?.([150, 80, 150]); } catch {}
}

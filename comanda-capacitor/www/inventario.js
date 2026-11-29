// Stock: descuento por venta, alertas, lista de compras, registro de compras y gastos (pestañas de Gestión).
import { ic } from './iconos.js';
import { hoyTexto } from './caja.js';
import { compartirTexto } from './nativo.js';

export const CATEGORIAS_GASTO = ['Arriendo', 'Sueldos', 'Luz', 'Agua', 'Gas', 'Internet / teléfono', 'Mantención', 'Impuestos', 'Otros'];

export const stockBajo = i => i.minimo > 0 && (i.stock || 0) <= i.minimo;
export const prodBajo = p => p.controlaStock && p.minimo > 0 && (p.stock || 0) <= p.minimo;

// Resta del stock lo que consume una comanda: unidades del producto y gramos/ml de su receta.
export async function descontarStock(db, estado, items) {
  const tareas = [];
  items.forEach(it => {
    const p = estado.datos.productos.find(x => x.id === it.productoId);
    if (!p) return;
    if (p.controlaStock) tareas.push(db.incrementar('productos', p.id, 'stock', -it.cantidad));
    (p.receta || []).forEach(r => tareas.push(db.incrementar('ingredientes', r.ingredienteId, 'stock', -r.cantidad * it.cantidad)));
  });
  await Promise.all(tareas);
}

export function crearInventario({ estado, db, render, aviso, esc, pesos, $, abrirModal, cerrarModal }) {
  const v = estado.inv = { lineas: [] };
  const num = x => { const n = parseFloat(String(x).replace(',', '.')); return isNaN(n) ? 0 : n; };
  const fechaCorta = ms => new Date(ms).toLocaleDateString('es-CL', { day: '2-digit', month: 'short' });

  // Artículos que se pueden comprar: ingredientes y productos con unidades contadas.
  function articulos() {
    return [
      ...estado.datos.ingredientes.map(i => ({ clave: 'i:' + i.id, col: 'ingredientes', id: i.id, nombre: i.nombre, unidad: i.unidad, stock: i.stock || 0, minimo: i.minimo || 0 })),
      ...estado.datos.productos.filter(p => p.controlaStock).map(p => ({ clave: 'p:' + p.id, col: 'productos', id: p.id, nombre: p.nombre, unidad: 'un', stock: p.stock || 0, minimo: p.minimo || 0 }))
    ].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }
  // Sugerencia: reponer hasta el doble del mínimo.
  const sugerido = a => Math.max(0, +(a.minimo * 2 - a.stock).toFixed(1));

  function pantallaInventario() {
    const todos = articulos(), bajos = todos.filter(a => a.minimo > 0 && a.stock <= a.minimo);
    const compras = [...estado.datos.compras].sort((a, b) => b.fecha - a.fecha);
    return `<div class="kpis dos"><div><small>Bajo el mínimo</small><b style="color:${bajos.length ? 'var(--alerta)' : 'var(--ok)'}">${bajos.length}</b></div>
        <div><small>Compras del mes</small><b>${pesos(compras.reduce((s, c) => s + c.total, 0))}</b></div></div>
      <div class="grupo">Lista de compras</div>
      ${bajos.length ? bajos.map(a => `<div class="tarjeta"><span class="miniatura alerta">${ic('alerta', 22)}</span><div class="info">
          <div class="titulo">${esc(a.nombre)}</div><div class="det">Quedan ${fmt(a.stock)} ${a.unidad} · mínimo ${fmt(a.minimo)}</div></div>
          <div class="der"><small style="color:var(--suave)">Comprar</small><b>${fmt(sugerido(a))} ${a.unidad}</b></div></div>`).join('')
        + `<button class="sec" style="width:100%" onclick="app.inv.copiarLista()">${ic('recibo', 18)} Copiar lista para enviar</button>`
        : '<p class="vacio">Todo el stock está sobre el mínimo.</p>'}
      <div class="grupo">Stock actual</div>
      ${todos.length ? `<div class="comanda">${todos.map(a => `<div class="item"><span>${esc(a.nombre)}</span>
        <b style="color:${a.minimo > 0 && a.stock <= a.minimo ? 'var(--alerta)' : 'inherit'}">${fmt(a.stock)} ${a.unidad}</b></div>`).join('')}</div>` : '<p class="vacio">Sin ingredientes ni productos con stock.</p>'}
      <div class="grupo">Compras de este mes</div>
      ${compras.length ? compras.map(c => `<div class="tarjeta"><span class="miniatura">${ic('recibo', 22)}</span><div class="info">
          <div class="titulo">${esc(c.proveedor || 'Compra')}</div><div class="det">${fechaCorta(c.fecha)} · ${c.detalle.length} ${c.detalle.length === 1 ? 'artículo' : 'artículos'}</div></div>
          <b>${pesos(c.total)}</b></div>`).join('') : '<p class="vacio">Sin compras registradas este mes.</p>'}
      <button class="flotante" onclick="app.inv.nuevaCompra()">${ic('mas', 18)} Compra</button>`;
  }

  const fmt = n => (+(+n).toFixed(1)).toLocaleString('es-CL');

  function formCompra() {
    const arts = articulos();
    if (!arts.length) { aviso('Primero crea ingredientes'); return; }
    abrirModal(`<h2>Registrar compra</h2>
      <div class="fila"><div><label>Proveedor</label><input id="cProv" placeholder="Opcional"></div>
        <div><label>Fecha</label><input id="cFecha" type="date" value="${hoyTexto()}"></div></div>
      <label>Artículos comprados</label><div id="cLineas"></div>
      <button class="sec chico" onclick="app.inv.agregarLinea()">${ic('mas', 14)} Artículo</button>
      <div class="total"><span>Total</span><span id="cTotal">${pesos(0)}</span></div>
      <div class="acciones"><button class="sec" onclick="app.cerrarModal()">Cancelar</button><button onclick="app.inv.guardarCompra()">Guardar compra</button></div>`);
    pintarLineas();
  }

  function pintarLineas() {
    const arts = articulos();
    $('#cLineas').innerHTML = v.lineas.map((l, k) => {
      const a = arts.find(x => x.clave === l.clave);
      return `<div class="receta">
        <div class="fila"><select onchange="app.inv.linea(${k},'clave',this.value,true)">${arts.map(x =>
          `<option value="${x.clave}" ${x.clave === l.clave ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select>
          <button class="sec chico fijo" onclick="app.inv.quitarLinea(${k})">${ic('menos', 14)}</button></div>
        <div class="fila" style="margin-top:6px"><input type="number" inputmode="decimal" placeholder="Cantidad (${a?.unidad || ''})" value="${l.cantidad || ''}" oninput="app.inv.linea(${k},'cantidad',this.value)">
          <input type="number" inputmode="numeric" placeholder="Costo $" value="${l.costo || ''}" oninput="app.inv.linea(${k},'costo',this.value)"></div></div>`;
    }).join('');
    $('#cTotal').textContent = pesos(v.lineas.reduce((s, l) => s + num(l.costo), 0));
  }

  function formGasto(g = {}) {
    abrirModal(`<h2>${g.id ? 'Editar' : 'Nuevo'} gasto</h2>
      <label>Categoría</label><select id="gCat">${CATEGORIAS_GASTO.map(c => `<option ${g.categoria === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
      <label>Descripción</label><input id="gDesc" value="${esc(g.descripcion || '')}" placeholder="Ej: Arriendo noviembre">
      <div class="fila"><div><label>Monto</label><input id="gMonto" type="number" inputmode="numeric" value="${g.monto ?? ''}"></div>
        <div><label>Fecha</label><input id="gFecha" type="date" value="${g.dia || hoyTexto()}"></div></div>
      <div class="acciones">${g.id ? `<button class="peligro" onclick="app.inv.borrarGasto('${g.id}')">Borrar</button>` : ''}
        <button class="sec" onclick="app.cerrarModal()">Cancelar</button><button onclick="app.inv.guardarGasto('${g.id || ''}')">Guardar</button></div>`);
  }

  // Convierte AAAA-MM-DD del calendario a fecha (mediodía, para evitar saltos por zona horaria).
  const fechaDe = t => { const [a, m, d] = (t || hoyTexto()).split('-').map(Number); return new Date(a, m - 1, d, 12).getTime(); };

  const acciones = {
    nuevaCompra() { v.lineas = []; formCompra(); acciones.agregarLinea(); },
    agregarLinea() { const a = articulos()[0]; if (a) { v.lineas.push({ clave: a.clave, cantidad: '', costo: '' }); pintarLineas(); } },
    quitarLinea(k) { v.lineas.splice(k, 1); pintarLineas(); },
    linea(k, campo, valor, repintar) {
      v.lineas[k][campo] = valor;
      if (repintar) pintarLineas(); else $('#cTotal').textContent = pesos(v.lineas.reduce((s, l) => s + num(l.costo), 0));
    },
    async guardarCompra() {
      const arts = articulos();
      const detalle = v.lineas.filter(l => num(l.cantidad) > 0).map(l => {
        const a = arts.find(x => x.clave === l.clave);
        return { col: a.col, id: a.id, nombre: a.nombre, unidad: a.unidad, cantidad: num(l.cantidad), costo: num(l.costo) };
      });
      if (!detalle.length) { aviso('Agrega al menos un artículo con cantidad'); return; }
      const dia = $('#cFecha').value || hoyTexto();
      await db.agregar('compras', { proveedor: $('#cProv').value.trim(), detalle, total: detalle.reduce((s, d) => s + d.costo, 0),
        fecha: fechaDe(dia), dia, mes: dia.slice(0, 7), registradoPor: estado.nombre() });
      await Promise.all(detalle.map(d => db.incrementar(d.col, d.id, 'stock', d.cantidad)));
      cerrarModal(); aviso('Compra registrada y stock actualizado');
    },
    copiarLista() {
      const lista = articulos().filter(a => a.minimo > 0 && a.stock <= a.minimo).map(a => `• ${a.nombre}: ${fmt(sugerido(a))} ${a.unidad}`).join('\n');
      const texto = `Lista de compras ${new Date().toLocaleDateString('es-CL')}\n${lista}`;
      compartirTexto(texto).then(r => { if (r === 'copiado') aviso('Lista copiada'); }, () => aviso('No se pudo copiar'));
    },
    nuevoGasto: () => formGasto(),
    editarGasto: id => formGasto(estado.datos.gastos.find(g => g.id === id) || estado.conta?.datos.gastos.find(g => g.id === id)),
    async guardarGasto(id) {
      const monto = num($('#gMonto').value);
      if (monto <= 0) { aviso('Ingresa el monto'); return; }
      const dia = $('#gFecha').value || hoyTexto();
      const datos = { categoria: $('#gCat').value, descripcion: $('#gDesc').value.trim(), monto, fecha: fechaDe(dia), dia, mes: dia.slice(0, 7), registradoPor: estado.nombre() };
      id ? await db.guardar('gastos', id, datos) : await db.agregar('gastos', datos);
      cerrarModal(); aviso('Gasto guardado');
    },
    async borrarGasto(id) { await db.borrar('gastos', id); cerrarModal(); aviso('Gasto borrado'); }
  };

  return { pantallaInventario, acciones };
}

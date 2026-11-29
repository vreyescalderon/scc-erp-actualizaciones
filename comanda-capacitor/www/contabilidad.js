// Contabilidad básica por mes: ingresos (ventas + otros), egresos (gastos + compras), resultado y exportación CSV / Excel.
import { compartirArchivo } from './nativo.js';
import { ic } from './iconos.js';
import { hoyTexto, MEDIOS } from './caja.js';
import { config } from './config.js';

const CATEGORIAS_INGRESO = ['Eventos / catering', 'Arriendo de espacio', 'Aporte de socios', 'Devoluciones', 'Otros'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const XLSX_URL = './xlsx.full.min.js';

export function crearContabilidad({ estado, db, render, aviso, esc, pesos, $, abrirModal, cerrarModal, ajustes }) {
  const v = estado.conta = { mes: hoyTexto().slice(0, 7), vista: 'resumen', datos: { ventas: [], compras: [], gastos: [], ingresos: [] }, subs: [], mesSub: null };
  const num = x => { const n = parseFloat(String(x).replace(',', '.')); return isNaN(n) ? 0 : n; };
  const nombreMes = m => { const [a, n] = m.split('-'); return `${MESES[+n - 1]} ${a}`; };
  const fechaCL = dia => dia.split('-').reverse().join('-');
  const fechaDe = t => { const [a, m, d] = t.split('-').map(Number); return new Date(a, m - 1, d, 12).getTime(); };

  // Escucha solo los datos del mes elegido; se rehace al cambiar de mes.
  function suscribir() {
    if (v.mesSub === v.mes) return;
    v.subs.forEach(f => f()); v.subs = []; v.mesSub = v.mes;
    ['ventas', 'compras', 'gastos', 'ingresos'].forEach(col => v.subs.push(db.escuchar(col, filas => {
      v.datos[col] = filas;
      if (estado.pestana === 'conta' && $('#modal').classList.contains('oculto') && !document.activeElement?.matches('input,textarea,select')) render();
    }, ['mes', v.mes])));
  }

  // Resume el mes en totales y en filas de movimientos (las mismas que se exportan).
  function calcular() {
    const d = v.datos;
    const ventas = d.ventas.reduce((s, x) => s + x.subtotal, 0), propinas = d.ventas.reduce((s, x) => s + (x.propina || 0), 0);
    const otros = d.ingresos.reduce((s, x) => s + x.monto, 0);
    const gastos = d.gastos.reduce((s, x) => s + x.monto, 0), compras = d.compras.reduce((s, x) => s + x.total, 0);
    const movs = [];
    const porDia = {};
    d.ventas.forEach(x => {
      const k = x.dia + '|' + x.medio;
      const r = porDia[k] ||= { dia: x.dia, medio: x.medio, monto: 0, propina: 0, n: 0 };
      r.monto += x.subtotal; r.propina += x.propina || 0; r.n++;
    });
    Object.values(porDia).forEach(r => {
      movs.push({ dia: r.dia, tipo: 'Ingreso', categoria: 'Ventas', descripcion: `Ventas del día (${r.n} ${r.n === 1 ? 'mesa' : 'mesas'})`, medio: MEDIOS[r.medio]?.[0] || r.medio, monto: r.monto });
      if (r.propina) movs.push({ dia: r.dia, tipo: 'Propina', categoria: 'Propinas del personal', descripcion: 'Propinas (no son ingreso del local)', medio: MEDIOS[r.medio]?.[0] || r.medio, monto: r.propina });
    });
    d.ingresos.forEach(x => movs.push({ id: x.id, clase: 'ingreso', dia: x.dia, tipo: 'Ingreso', categoria: x.categoria, descripcion: x.descripcion || x.categoria, medio: MEDIOS[x.medio]?.[0] || '', monto: x.monto }));
    d.gastos.forEach(x => movs.push({ id: x.id, clase: 'gasto', dia: x.dia, tipo: 'Egreso', categoria: x.categoria, descripcion: x.descripcion || x.categoria, medio: '', monto: x.monto }));
    d.compras.forEach(x => movs.push({ dia: x.dia, tipo: 'Egreso', categoria: 'Compras de insumos', descripcion: `${x.proveedor || 'Compra'}: ${x.detalle.map(i => `${i.nombre} ${i.cantidad} ${i.unidad}`).join(', ')}`, medio: '', monto: x.total }));
    movs.sort((a, b) => a.dia.localeCompare(b.dia) || a.tipo.localeCompare(b.tipo));
    const ingresos = ventas + otros, egresos = gastos + compras;
    return { ventas, propinas, otros, gastos, compras, ingresos, egresos, resultado: ingresos - egresos, movs };
  }

  function pantalla() {
    suscribir();
    const t = calcular();
    const tabs = { resumen: 'Resumen', ingresos: 'Ingresos', egresos: 'Egresos' };
    return `<div class="selMes"><button class="sec" onclick="app.conta.mes(-1)">${ic('volver', 18)}</button>
        <b>${nombreMes(v.mes)}</b>
        <button class="sec" onclick="app.conta.mes(1)" ${v.mes >= hoyTexto().slice(0, 7) ? 'disabled' : ''}><span style="transform:scaleX(-1);display:inline-flex">${ic('volver', 18)}</span></button></div>
      <div class="resultado ${t.resultado < 0 ? 'neg' : ''}"><small>Resultado del mes</small><b>${pesos(t.resultado)}</b>
        <div class="fila"><span>${ic('mas', 14)} Ingresos ${pesos(t.ingresos)}</span><span>${ic('menos', 14)} Egresos ${pesos(t.egresos)}</span></div></div>
      <div class="pestanas">${Object.entries(tabs).map(([k, n]) => `<button class="${v.vista === k ? 'activa' : ''}" onclick="app.conta.vista('${k}')">${n}</button>`).join('')}</div>
      ${({ resumen: vistaResumen, ingresos: vistaIngresos, egresos: vistaEgresos })[v.vista](t)}
      <div class="botones" style="margin-top:16px">
        <div class="fila"><button class="sec" onclick="app.conta.nuevoIngreso()">${ic('mas', 16)} Ingreso</button>
          <button class="sec" onclick="app.inv.nuevoGasto()">${ic('menos', 16)} Gasto</button></div>
        <div class="fila"><button onclick="app.conta.exportarCsv()">${ic('recibo', 16)} CSV</button>
          <button onclick="app.conta.exportarExcel()">${ic('recibo', 16)} Excel</button></div></div>
      ${tarjetaContabilidad()}`;
  }

  // Ofrece el servicio de contabilidad externo (Coach Contabilidad) por WhatsApp.
  function tarjetaContabilidad() {
    const k = config.contabilidad;
    if (!k?.whatsapp) return '';
    const texto = encodeURIComponent(`Hola, tengo la cafetería "${ajustes().nombre || estado.local?.nombre || ''}" y me interesa que lleven mi contabilidad.`);
    return `<div class="servicio"><span class="avatar">${ic('recibo', 28)}</span>
      <div><b>¿Quieres que llevemos tu contabilidad?</b><p>Envía tu resumen mensual y nosotros nos encargamos. ${esc(k.nombre)}</p>
      <a class="boton" href="https://wa.me/${k.whatsapp}?text=${texto}" target="_blank" rel="noopener">${ic('enviar', 16)} Escribir por WhatsApp</a></div></div>`;
  }

  function vistaResumen(t) {
    const porMedio = {};
    v.datos.ventas.forEach(x => porMedio[x.medio] = (porMedio[x.medio] || 0) + x.subtotal);
    const porCat = { 'Compras de insumos': t.compras };
    v.datos.gastos.forEach(g => porCat[g.categoria] = (porCat[g.categoria] || 0) + g.monto);
    const prods = ventasPorProducto().slice(0, 5);
    return `<div class="grupo">Ingresos</div><div class="comanda">
        <div class="item"><span>Ventas</span><b>${pesos(t.ventas)}</b></div>
        ${Object.entries(porMedio).map(([k, m]) => `<div class="item sub"><span>${MEDIOS[k]?.[0] || k}</span><span>${pesos(m)}</span></div>`).join('')}
        <div class="item"><span>Otros ingresos</span><b>${pesos(t.otros)}</b></div>
        <div class="item linea"><span>Propinas del personal <small>(no suman)</small></span><span>${pesos(t.propinas)}</span></div></div>
      <div class="grupo">Egresos</div><div class="comanda">
        ${Object.entries(porCat).filter(x => x[1]).sort((a, b) => b[1] - a[1]).map(([k, m]) => `<div class="item"><span>${esc(k)}</span><b>${pesos(m)}</b></div>`).join('') || '<div class="item"><span>Sin egresos</span></div>'}</div>
      ${prods.length ? `<div class="grupo">Más vendidos</div><div class="comanda">${prods.map(p => `<div class="item"><span>${p.cantidad} × ${esc(p.nombre)}</span><span>${pesos(p.total)}</span></div>`).join('')}</div>` : ''}`;
  }

  function vistaIngresos(t) {
    const filas = t.movs.filter(m => m.tipo !== 'Egreso');
    return filas.length ? filas.map(m => fila(m, m.tipo === 'Propina' ? 'propina' : 'ingreso')).join('') : '<p class="vacio">Sin ingresos este mes.</p>';
  }
  function vistaEgresos(t) {
    const filas = t.movs.filter(m => m.tipo === 'Egreso');
    return filas.length ? filas.map(m => fila(m, 'egreso')).join('') : '<p class="vacio">Sin egresos este mes.</p>';
  }
  function fila(m, clase) {
    const accion = m.clase === 'ingreso' ? `onclick="app.conta.editarIngreso('${m.id}')"` : m.clase === 'gasto' ? `onclick="app.inv.editarGasto('${m.id}')"` : '';
    return `<div class="tarjeta ${accion ? 'toque' : ''}" ${accion}><span class="miniatura mov ${clase}">${ic(clase === 'egreso' ? 'menos' : 'mas', 20)}</span>
      <div class="info"><div class="titulo">${esc(m.descripcion)}</div><div class="det">${fechaCL(m.dia).slice(0, 5)} · ${esc(m.categoria)}${m.medio ? ' · ' + m.medio : ''}</div></div>
      <b class="monto ${clase}">${clase === 'egreso' ? '−' : ''}${pesos(m.monto)}</b></div>`;
  }

  function ventasPorProducto() {
    const mapa = {};
    v.datos.ventas.forEach(x => x.items.forEach(i => {
      const r = mapa[i.nombre] ||= { nombre: i.nombre, cantidad: 0, total: 0 };
      r.cantidad += i.cantidad; r.total += i.precio * i.cantidad;
    }));
    return Object.values(mapa).sort((a, b) => b.total - a.total);
  }

  function formIngreso(x = {}) {
    abrirModal(`<h2>${x.id ? 'Editar' : 'Otro'} ingreso</h2>
      <label>Categoría</label><select id="oCat">${CATEGORIAS_INGRESO.map(c => `<option ${x.categoria === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
      <label>Descripción</label><input id="oDesc" value="${esc(x.descripcion || '')}" placeholder="Ej: Coffee break empresa">
      <div class="fila"><div><label>Monto</label><input id="oMonto" type="number" inputmode="numeric" value="${x.monto ?? ''}"></div>
        <div><label>Fecha</label><input id="oFecha" type="date" value="${x.dia || hoyTexto()}"></div></div>
      <label>Medio de pago</label><select id="oMedio">${Object.entries(MEDIOS).map(([k, [n]]) => `<option value="${k}" ${x.medio === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
      <div class="acciones">${x.id ? `<button class="peligro" onclick="app.conta.borrarIngreso('${x.id}')">Borrar</button>` : ''}
        <button class="sec" onclick="app.cerrarModal()">Cancelar</button><button onclick="app.conta.guardarIngreso('${x.id || ''}')">Guardar</button></div>`);
  }

  // Entrega el archivo: lo comparte (WhatsApp, correo) si el celular lo permite; si no, lo descarga.
  const entregar = (blob, nombre) => compartirArchivo(blob, nombre);

  const COLUMNAS = ['Fecha', 'Tipo', 'Categoría', 'Descripción', 'Medio de pago', 'Monto'];
  const filaExport = m => [fechaCL(m.dia), m.tipo, m.categoria, m.descripcion, m.medio, Math.round(m.monto)];
  const nombreArchivo = ext => `${(ajustes().nombre || 'cafeteria').replace(/[^\w\-áéíóúñ ]/gi, '').trim().replace(/\s+/g, '_')}_${v.mes}.${ext}`;

  function cargarXlsx() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    return new Promise((ok, mal) => {
      const s = document.createElement('script');
      s.src = XLSX_URL; s.onload = () => ok(window.XLSX); s.onerror = mal; document.head.appendChild(s);
    });
  }

  const acciones = {
    mes(d) {
      const [a, m] = v.mes.split('-').map(Number), f = new Date(a, m - 1 + d, 1);
      v.mes = hoyTexto(f).slice(0, 7); v.datos = { ventas: [], compras: [], gastos: [], ingresos: [] }; render();
    },
    vista(k) { v.vista = k; render(); },
    nuevoIngreso: () => formIngreso(),
    editarIngreso: id => formIngreso(v.datos.ingresos.find(x => x.id === id)),
    async guardarIngreso(id) {
      const monto = num($('#oMonto').value);
      if (monto <= 0) { aviso('Ingresa el monto'); return; }
      const dia = $('#oFecha').value || hoyTexto();
      const datos = { categoria: $('#oCat').value, descripcion: $('#oDesc').value.trim(), monto, medio: $('#oMedio').value,
        fecha: fechaDe(dia), dia, mes: dia.slice(0, 7), registradoPor: estado.nombre() };
      id ? await db.guardar('ingresos', id, datos) : await db.agregar('ingresos', datos);
      cerrarModal(); aviso('Ingreso guardado');
    },
    async borrarIngreso(id) { await db.borrar('ingresos', id); cerrarModal(); aviso('Ingreso borrado'); },

    // CSV separado por punto y coma (Excel en español lo abre directo), con BOM para que respete tildes.
    async exportarCsv() {
      const t = calcular();
      if (!t.movs.length) { aviso('No hay movimientos este mes'); return; }
      const celda = x => { const s = String(x ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
      const texto = [COLUMNAS, ...t.movs.map(filaExport)].map(f => f.map(celda).join(';')).join('\r\n');
      await entregar(new Blob(['﻿' + texto], { type: 'text/csv;charset=utf-8' }), nombreArchivo('csv'));
    },

    async exportarExcel() {
      const t = calcular();
      let X;
      try { X = await cargarXlsx(); } catch { aviso('No se pudo generar el Excel'); return; }
      const wb = X.utils.book_new();
      const resumen = [
        [`${ajustes().nombre || 'Cafetería'} · ${nombreMes(v.mes)}`], [],
        ['Ventas', t.ventas], ['Otros ingresos', t.otros], ['Total ingresos', t.ingresos], [],
        ['Compras de insumos', t.compras], ['Gastos', t.gastos], ['Total egresos', t.egresos], [],
        ['Resultado del mes', t.resultado], [], ['Propinas del personal (no suman)', t.propinas]
      ];
      const hojas = {
        Resumen: resumen,
        Movimientos: [COLUMNAS, ...t.movs.map(filaExport)],
        'Ventas por producto': [['Producto', 'Cantidad', 'Total'], ...ventasPorProducto().map(p => [p.nombre, p.cantidad, p.total])],
        'Detalle ventas': [['Fecha', 'Hora', 'Mesa', 'Mesero', 'Cajero', 'Medio de pago', 'Subtotal', 'Propina', 'Total'],
          ...[...v.datos.ventas].sort((a, b) => a.fecha - b.fecha).map(x => [fechaCL(x.dia), new Date(x.fecha).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }),
            x.mesaNumero, x.mesero || '', x.cajero || '', MEDIOS[x.medio]?.[0] || x.medio, x.subtotal, x.propina || 0, x.total])]
      };
      Object.entries(hojas).forEach(([n, filas]) => {
        const h = X.utils.aoa_to_sheet(filas);
        h['!cols'] = filas.reduce((w, f) => f.map((c, i) => Math.max(w[i] || 8, Math.min(50, String(c ?? '').length + 2))), []).map(wch => ({ wch }));
        X.utils.book_append_sheet(wb, h, n);
      });
      const datos = X.write(wb, { bookType: 'xlsx', type: 'array' });
      await entregar(new Blob([datos], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), nombreArchivo('xlsx'));
    }
  };

  return { pantalla, acciones };
}

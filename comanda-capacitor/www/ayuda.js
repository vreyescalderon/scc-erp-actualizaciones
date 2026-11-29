// Manual de usuario dentro de la app: botón "?" y guía corta según el rol de quien está conectado.
import { ic } from './iconos.js';

const SECCIONES = {
  entrar: ['Cómo entrar', [
    ['Trabajadores', 'Toca <b>Tengo un código de local</b>, escribe el código que te dio el dueño/a y luego tu <b>usuario</b> y <b>PIN</b> de 6 números. El código se pide solo la primera vez.'],
    ['Dueño/a del local', 'Toca <b>Soy dueño/a: entrar con correo</b> y usa el correo y la contraseña con que creaste la cafetería. No necesitas código ni PIN.'],
    ['Cafetería nueva', 'Toca <b>Crear mi cafetería</b>: tienes 30 días gratis. Al terminar verás el <b>código del local</b>; anótalo para tus trabajadores.'],
    ['¿Olvidaste algo?', 'PIN: pídele al dueño/a un <b>PIN nuevo</b> (Gestión > Equipo). Contraseña del dueño/a: toca <b>Olvidé mi contraseña</b> y llegará un correo.']]],
  mesero: ['Mesero', [
    ['1. Elige la mesa', 'En <b>Mesas</b> toca la mesa. Las mesas ocupadas se ven marcadas.'],
    ['2. Agrega productos', 'Toca cada producto para sumarlo. Usa + y − para la cantidad y agrega una nota si el cliente pide algo especial.'],
    ['3. Envía a cocina', 'Toca <b>Enviar a cocina</b>. Puedes volver a la mesa y <b>Seguir agregando</b> cuando pidan más.'],
    ['4. Entrega', 'Cuando cocina marque <b>Listo</b> te aparecerá el aviso. Lleva el pedido y toca <b>Marcar entregado</b>.'],
    ['5. La cuenta', 'Toca <b>Pedir cuenta a caja</b>. Caja cobra y la mesa queda libre.']]],
  cocina: ['Cocina', [
    ['Pedidos', 'Los pedidos llegan solos, del más antiguo al más nuevo. Toca uno para ver la <b>receta</b> de cada producto.'],
    ['Colores por espera', '<b>Verde</b> menos de 15 min · <b>amarillo</b> 15 a 20 · <b>naranjo</b> 20 a 25 · <b>rojo</b> más de 25. Atiende primero los rojos.'],
    ['Avanzar', 'Toca <b>Comenzar</b> al empezar a prepararlo y <b>Listo</b> cuando esté para entregar. El mesero recibe el aviso.'],
    ['Error', 'Si marcaste Listo por error, toca <b>Volver a pendientes</b>.']]],
  caja: ['Caja', [
    ['Cuentas por cobrar', 'Aparecen las mesas que pidieron la cuenta, con el detalle y el total.'],
    ['Cobrar', 'Elige la <b>propina</b> (puedes cambiarla o quitarla) y el <b>medio de pago</b>: efectivo, tarjeta o transferencia. Toca <b>Cobrar</b>.'],
    ['El pago', 'Comanda registra la venta; el cobro con tarjeta se hace en tu máquina (Point) como siempre.'],
    ['Ventas de hoy', 'En <b>Ventas de hoy</b> ves el total del día, la propina y cuánto entró por cada medio de pago.']]],
  admin: ['Dueño / Admin', [
    ['Barra de abajo', 'Como admin ves todo: <b>Mesas</b>, <b>Cocina</b>, <b>Caja</b> y <b>Gestión</b>.'],
    ['Productos', 'Crea tus productos con precio y categoría. Puedes controlar unidades (ej. botellas) y anotar la <b>receta</b> con gramos de cada ingrediente.'],
    ['Ingredientes e Inventario', 'Registra ingredientes con su stock y mínimo. Cada venta descuenta solo lo que usa. En <b>Inventario</b> ves la lista de compras y registras lo que compras.'],
    ['Contabilidad', 'Ingresos y gastos del mes. Exporta a <b>Excel o CSV</b> para tu contador.'],
    ['Equipo', 'Crea a cada trabajador con su <b>usuario</b>, <b>PIN</b> y rol. Usa <b>Compartir</b> para enviarle sus datos. Desde aquí lo bloqueas o le das un PIN nuevo.'],
    ['Mesas y Ajustes', 'Define tus mesas, sube tu logo, elige colores y la propina sugerida.']]],
  panel: ['Panel general', [
    ['Resumen', 'Arriba ves cuántos locales hay, cuántos pagaron, están en prueba o vencidos.'],
    ['Locales', 'Busca por nombre o código y toca un local para ver sus datos, dueño y trabajadores.'],
    ['Licencia', 'Activa el local cuando pague, dale +15 días de prueba o suspéndelo.'],
    ['Soporte', '<b>Entrar en modo soporte</b> abre el local como admin para corregir datos. Toca <b>Volver al panel</b> al terminar.'],
    ['Trabajadores', 'Bloquea o desbloquea, da un PIN nuevo o envía al dueño/a el correo para recuperar su contraseña.']]]
};

export function crearAyuda({ estado, abrirModal, leerPref, guardarPref }) {
  let actual = null;

  // Secciones que puede ver quien está conectado.
  function disponibles() {
    if (estado.cuentas?.pantalla === 'panel') return ['panel'];
    if (estado.cuentas?.pantalla !== 'app') return ['entrar'];
    const roles = estado.usuario?.roles || [];
    return roles.includes('admin') ? ['admin', 'mesero', 'cocina', 'caja'] : ['mesero', 'cocina', 'caja'].filter(r => roles.includes(r));
  }
  const deVista = () => ({ mesas: 'mesero', gestion: 'admin' })[estado.rol === 'admin' ? estado.adminVista : estado.rol] || estado.rol;

  function abrir(sec) {
    const ds = disponibles();
    actual = ds.includes(sec) ? sec : ds.includes(deVista()) ? deVista() : ds[0];
    const [titulo, pasos] = SECCIONES[actual];
    abrirModal(`<h2>${ic('ayuda', 22)} Ayuda · ${titulo}</h2>
      ${ds.length > 1 ? `<div class="pestanas">${ds.map(k => `<button class="${k === actual ? 'activa' : ''}" onclick="app.ayuda('${k}')">${SECCIONES[k][0]}</button>`).join('')}</div>` : ''}
      <div class="ayuda">${pasos.map(([t, d]) => `<div class="paso"><b>${t}</b><p>${d}</p></div>`).join('')}</div>
      <div class="acciones"><button onclick="app.cerrarModal()">Entendido</button></div>`);
  }

  const boton = (clase = 'salir') => `<button class="${clase} ayudaBtn" onclick="app.ayuda()" aria-label="Ayuda">${ic('ayuda', 18)}</button>`;

  // La primera vez que alguien usa un rol en este celular, se abre su guía.
  function primeraVez() {
    const sec = estado.cuentas?.pantalla === 'panel' ? 'panel' : deVista();
    if (!sec || !SECCIONES[sec] || leerPref('ayuda_' + sec)) return;
    guardarPref('ayuda_' + sec, '1');
    setTimeout(() => abrir(sec), 400);
  }

  return { abrir, boton, primeraVez };
}

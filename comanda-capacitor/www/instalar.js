// Botón "Instalar app": usa el aviso nativo en Android/PC y muestra los pasos en iPhone.
import { ic } from './iconos.js';

let aviso = null;
const instalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const esIphone = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

export function iniciarInstalar(render) {
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); aviso = e; render(); });
  window.addEventListener('appinstalled', () => { aviso = null; render(); });
}

// HTML del botón; vacío si la app ya está instalada o el navegador no permite instalar.
export function botonInstalar() {
  if (instalada() || (!aviso && !esIphone())) return '';
  return `<button class="sec" style="width:100%;margin-top:14px" onclick="app.instalar()">${ic('mas', 18)} Instalar app en este celular</button>`;
}

export async function instalar(abrirModal) {
  if (aviso) { aviso.prompt(); await aviso.userChoice; aviso = null; return; }
  abrirModal(`<h2>Instalar en iPhone</h2>
    <ol style="line-height:1.9;padding-left:20px">
      <li>Abre esta página en <b>Safari</b>.</li>
      <li>Toca el botón <b>Compartir</b> (cuadrado con flecha).</li>
      <li>Elige <b>Agregar a pantalla de inicio</b>.</li>
      <li>Toca <b>Agregar</b>.</li></ol>
    <div class="acciones"><button onclick="app.cerrarModal()">Entendido</button></div>`);
}

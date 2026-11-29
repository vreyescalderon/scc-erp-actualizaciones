// Aviso de actualización de la app instalada (APK): compara con version.json publicado en el sitio.
import { config } from './config.js';
import { esApp } from './nativo.js';

export async function revisarActualizacion(abrirModal) {
  if (!esApp || !config.urlVersion) return;
  try {
    const r = await fetch(config.urlVersion + '?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return;
    const v = await r.json();
    if (!(v.codigo > config.versionCodigo)) return;
    const nov = (v.novedades || []).map(n => `<li>${String(n).replace(/</g, '&lt;')}</li>`).join('');
    abrirModal(`<h2>Hay una versión nueva</h2>
      <p>Comanda <b>${v.version}</b> ya está disponible (tienes la ${config.version}).</p>
      ${nov ? `<ul style="line-height:1.7;padding-left:20px">${nov}</ul>` : ''}
      <p style="color:var(--suave);font-size:13px">Se descarga el instalador. Ábrelo y toca <b>Actualizar</b>; tus datos no se pierden.</p>
      <div class="acciones"><button class="sec" onclick="app.cerrarModal()">Más tarde</button>
        <a class="boton" href="${v.apk}" target="_blank" rel="noopener" onclick="setTimeout(app.cerrarModal, 300)">Descargar actualización</a></div>`);
  } catch (e) { console.warn('actualización', e); }
}

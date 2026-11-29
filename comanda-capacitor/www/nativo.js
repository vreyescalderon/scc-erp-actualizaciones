// Funciones que usan el celular cuando Comanda corre como app instalada (APK); en el navegador usan la web.
const cap = window.Capacitor;
export const esApp = !!cap?.isNativePlatform?.();
const P = cap?.Plugins || {};

const aBase64 = blob => new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = mal; r.readAsDataURL(blob); });

// Comparte un texto (WhatsApp, correo, etc.); si no se puede, lo copia. Devuelve 'copiado' cuando lo copió.
export async function compartirTexto(texto) {
  if (esApp && P.Share) { try { await P.Share.share({ text: texto }); } catch {} return; }
  if (navigator.share) { navigator.share({ text: texto }).catch(() => {}); return; }
  await navigator.clipboard?.writeText(texto); return 'copiado';
}

// Comparte o guarda un archivo generado (CSV / Excel).
export async function compartirArchivo(blob, nombre) {
  if (esApp && P.Filesystem && P.Share) {
    const r = await P.Filesystem.writeFile({ path: nombre, data: await aBase64(blob), directory: 'CACHE' });
    try { await P.Share.share({ title: nombre, files: [r.uri] }); } catch {}
    return;
  }
  const archivo = new File([blob], nombre, { type: blob.type });
  if (navigator.canShare?.({ files: [archivo] })) {
    try { await navigator.share({ files: [archivo], title: nombre }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nombre; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

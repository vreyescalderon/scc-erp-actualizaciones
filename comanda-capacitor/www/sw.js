// Guarda los archivos de la app para que abra rápido y sin conexión. Primero intenta la red.
const CACHE = 'comanda-v14';
const ARCHIVOS = ['./', './index.html', './estilos.css', './app.js', './db.js', './firebase-config.js', './config.js', './iconos.js',
  './mesero.js', './cocina.js', './caja.js', './inventario.js', './contabilidad.js', './cuentas.js', './instalar.js', './nativo.js', './ayuda.js', './actualizar.js', './instalar/index.html', './xlsx.full.min.js', './manifest.json', './icono.svg', './icono-192.png', './icono-512.png', './icono-180.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARCHIVOS))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.location.origin)) return;
  e.respondWith(fetch(e.request).then(r => {
    const copia = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); return r;
  }).catch(() => caches.match(e.request)));
});

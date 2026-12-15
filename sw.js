// sw.js — B3 Fuori funziona senza campo: tutti i file dell'app restano nel telefono.
// Quando cambi un file, cambia VERSIONE. I file si chiedono sempre "freschi" (non dalla memoria di 10 minuti di GitHub).
const VERSIONE = 'b3fuori-23';
const FILE = ['./', 'index.html', 'app.js', 'tempi.js', 'dropbox.js', 'manifest.webmanifest', 'icona-192.png', 'icona-512.png',
  'mp/vision_bundle.mjs', 'mp/vision_wasm_internal.js', 'mp/vision_wasm_internal.wasm', 'mp/blaze_face_short_range.tflite'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSIONE).then(c => c.addAll(FILE.map(f => new Request(f, { cache: 'reload' })))));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== VERSIONE).map(n => caches.delete(n)))));
  self.clients.claim();
});
// prima la rete (sempre fresca), se non c'e' campo la copia nel telefono
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    const copia = r.clone(); caches.open(VERSIONE).then(c => c.put(e.request, copia)); return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

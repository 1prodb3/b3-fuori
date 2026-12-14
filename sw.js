// sw.js — B3 Fuori funziona senza campo: tutti i file dell'app restano nel telefono.
// Quando cambi un file, cambia VERSIONE: al prossimo avvio con internet il telefono prende quelli nuovi.
const VERSIONE = 'b3fuori-4';
const FILE = ['./', 'index.html', 'app.js', 'tempi.js', 'manifest.webmanifest', 'icona-192.png', 'icona-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSIONE).then(c => c.addAll(FILE))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== VERSIONE).map(n => caches.delete(n)))));
  self.clients.claim();
});
// prima la rete (cosi' gli aggiornamenti arrivano), se non c'e' campo la copia nel telefono
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => {
    const copia = r.clone(); caches.open(VERSIONE).then(c => c.put(e.request, copia)); return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

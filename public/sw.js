/* Service worker BMS (PWA, 2026-12-15).
 * Sengaja minimal & aman untuk data bisnis:
 * - Halaman & data (Inertia/JSON, POST, dll.) TIDAK pernah disimpan: selalu dari server agar stok/harga/dokumen terbaru.
 * - Aset build Vite (/build/, nama ber-hash) & ikon disimpan (cache-first) agar aplikasi cepat dibuka.
 * - Tanpa internet: navigasi halaman menampilkan /offline.html.
 * Naikkan VERSI bila daftar PRECACHE berubah; cache lama dihapus otomatis saat aktif.
 */
const VERSI = 'bms-pwa-v1';
const OFFLINE = '/offline.html';
const PRECACHE = [OFFLINE, '/logo-icon.png', '/pwa-192.png', '/pwa-512.png', '/pwa-maskable-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSI).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('bms-pwa-') && k !== VERSI).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Halaman: selalu dari server; bila offline tampilkan halaman offline.
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE)));
    return;
  }

  // Aset build ber-hash & ikon: cache-first.
  const asetTetap = url.pathname.startsWith('/build/') || PRECACHE.includes(url.pathname);
  if (asetTetap) {
    event.respondWith(
      caches.match(req).then(
        (ada) =>
          ada ||
          fetch(req).then((res) => {
            if (res.ok && res.type === 'basic') {
              const salinan = res.clone();
              caches.open(VERSI).then((c) => c.put(req, salinan));
            }
            return res;
          }),
      ),
    );
  }
  // Selain itu (data Inertia, API, gambar unggahan, dll.): biarkan browser mengambil langsung dari server.
});
